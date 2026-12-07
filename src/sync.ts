import { invoke } from "@tauri-apps/api/core";
import { emptyWorkspace, validateWorkspace, type Workspace } from "./model";

export type CloudVersion = { id: string; createdTime: string; parents: string[] };
export type SyncMeta = { base: Workspace; parents: string[]; lastSync: string };
export type SyncStatus = {
  phase: "idle" | "syncing" | "synced" | "offline" | "conflict";
  message: string; lastSync: string; versions: CloudVersion[]; heads: CloudVersion[];
};
export interface SyncTransport {
  index(): Promise<CloudVersion[]>;
  read(id: string): Promise<Workspace>;
  publish(workspace: Workspace, parents: string[]): Promise<string>;
  metaLoad(): Promise<SyncMeta | null>;
  metaSave(meta: SyncMeta): Promise<void>;
  backup(workspace: Workspace): Promise<void>;
}
// Compare content, not property insertion order, dates, or the computer's clock.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  return JSON.stringify(value);
}
export const sameWorkspace = (a: Workspace, b: Workspace) => canonical(a) === canonical(b);
export function findHeads(versions: CloudVersion[]): CloudVersion[] {
  const ids = new Set(versions.map(v => v.id));
  if (ids.size !== versions.length) throw new Error("Lịch sử Drive có ID trùng.");
  const parents = new Set(versions.flatMap(v => v.parents));
  if (versions.some(v => v.parents.includes(v.id) || v.parents.some(p => !ids.has(p)))) throw new Error("Lịch sử Drive thiếu phiên bản gốc. Đồng bộ đã dừng để bảo vệ dữ liệu.");
  const heads = versions.filter(v => !parents.has(v.id));
  // Verify every node can be reached; cycles must not silently hide a branch.
  const visited = new Set<string>();
  const visit = (id: string, path: Set<string>) => {
    if (path.has(id)) throw new Error("Lịch sử Drive chứa vòng lặp.");
    if (visited.has(id)) return;
    const next = new Set(path).add(id);
    versions.find(v => v.id === id)?.parents.forEach(p => visit(p, next));
    visited.add(id);
  };
  heads.forEach(v => visit(v.id, new Set()));
  if (visited.size !== ids.size) throw new Error("Lịch sử Drive không hợp lệ.");
  return heads;
}
export function nativeTransport(email: string): SyncTransport {
  return {
    async index() {
      const files = await invoke<{id:string;description:string;createdTime:string}[]>("drive_index", {email});
      return files.map(f => {
        const meta = JSON.parse(f.description);
        if (meta.schema !== 1 || !Array.isArray(meta.parents) || !meta.parents.every((p: unknown) => typeof p === "string")) throw new Error("Phiên bản Drive chưa được hỗ trợ. Hãy cập nhật EasyNote.");
        return {id:f.id,createdTime:f.createdTime,parents:meta.parents};
      });
    },
    async read(id) {
      const data = await invoke<{schema:number;workspace:unknown}>("drive_read", {email,id});
      if (data.schema !== 1 || !validateWorkspace(data.workspace)) throw new Error("Phiên bản trên Drive không hợp lệ. Dữ liệu trên máy được giữ nguyên.");
      return data.workspace;
    },
    async publish(workspace, parents) { return (await invoke<{id:string}>("drive_publish", {email, workspace, parents})).id; },
    metaLoad: () => invoke("sync_meta_load", {email}),
    metaSave: meta => invoke("sync_meta_save", {email,meta}),
    backup: workspace => invoke("sync_backup", {email,workspace}),
  };
}

export class SyncEngine {
  status: SyncStatus = {phase:"idle",message:"Chờ đồng bộ",lastSync:"",versions:[],heads:[]};
  private meta: SyncMeta | null = null;
  private loaded = false;
  private running = false;
  private pending = false;
  private disposed = false;
  constructor(private transport: SyncTransport, private current: () => Workspace | null,
    private apply: (next:Workspace, expected:Workspace) => Promise<boolean>,
    private changed: (status:SyncStatus) => void) {}
  dispose() { this.disposed = true; }
  private emit(patch: Partial<SyncStatus>) { this.status = {...this.status,...patch}; if (!this.disposed) this.changed(this.status); }
  private async remember(base:Workspace, parents:string[]) {
    const meta = {base:structuredClone(base),parents:[...parents],lastSync:new Date().toISOString()};
    await this.transport.metaSave(meta);
    this.meta = meta;
    const clean = !!this.current() && sameWorkspace(base,this.current()!);
    if (!clean) this.pending = true;
    this.emit({phase:clean ? "synced" : "idle",message:clean ? "Đã đồng bộ Google Drive" : "Đã lưu trên máy; còn thay đổi chờ đồng bộ",lastSync:meta.lastSync});
  }
  // A resolution is explicit. Every branch and a local safety backup survive the choice.
  async run(choice?: "local" | {version:string}, expectedHeads?: string[]) {
    if (this.disposed || !this.current()) return;
    if (this.running) { if (!choice) this.pending = true; return; }
    const observedHeads = [...(expectedHeads || this.status.heads.map(h => h.id))].sort().join(",");
    this.running = true;
    this.emit({phase:"syncing",message:"Đang kiểm tra Google Drive…"});
    try {
      if (!this.loaded) {
        this.meta = await this.transport.metaLoad();
        if (this.meta && (!validateWorkspace(this.meta.base) || typeof this.meta.lastSync !== "string" || !Array.isArray(this.meta.parents) || !this.meta.parents.every(p => typeof p === "string"))) throw new Error("Trạng thái đồng bộ không hợp lệ. Hãy giữ bản sao lưu.");
        this.loaded = true;
        this.emit({lastSync:this.meta?.lastSync || ""});
      }
      const versions = await this.transport.index();
      const heads = findHeads(versions);
      this.emit({versions,heads});
      if (choice && observedHeads !== heads.map(h => h.id).sort().join(",")) {
        this.emit({phase:"conflict",message:"Drive vừa có phiên bản mới. Hãy xem lại các bản trước khi xác nhận."}); return;
      }
      if (this.disposed) return;
      if (this.meta?.parents.some(id => !versions.some(v => v.id === id))) throw new Error("Lịch sử Drive đã bị xóa hoặc thay đổi. Không tự ghi đè; hãy xuất sao lưu để khôi phục.");
      const remote = await Promise.all(heads.map(async v => ({...v,workspace:await this.transport.read(v.id)})));
      if (this.disposed) return;
      const local = this.current();
      if (!local) return;
      let next = local;
      let publish = false;
      if (choice) {
        if (choice !== "local") {
          const version = versions.find(v => v.id === choice.version);
          if (!version) throw new Error("Phiên bản đã chọn không còn trên Drive.");
          next = await this.transport.read(version.id);
          if (!sameWorkspace(local, this.current()!)) return;
        }
        await this.transport.backup(local);
        publish = true;
      } else {
        const unique = remote.filter((v,i) => !remote.slice(0,i).some(p => sameWorkspace(p.workspace,v.workspace)));
        if (unique.length > 1) {
          this.emit({phase:"conflict",message:"Hai máy đã tạo các phiên bản khác nhau. Chọn bản dùng tiếp; các bản còn lại vẫn được giữ."}); return;
        }
        const cloud = unique[0]?.workspace;
        if (cloud && sameWorkspace(local,cloud)) { await this.remember(local,heads.map(h => h.id)); return; }
        const localClean = this.meta ? sameWorkspace(local,this.meta.base) : sameWorkspace(local,emptyWorkspace());
        const remoteClean = !!cloud && !!this.meta && sameWorkspace(cloud,this.meta.base);
        if (cloud && !localClean && !remoteClean) {
          this.emit({phase:"conflict",message:"Cả máy này và Drive đều có thay đổi. Chọn bản dùng tiếp trước khi đồng bộ."}); return;
        }
        if (cloud && localClean) next = cloud;
        else publish = !!cloud || !sameWorkspace(local,emptyWorkspace());
        if (!sameWorkspace(local,next)) await this.transport.backup(local);
      }
      if (this.disposed || !sameWorkspace(local,this.current()!)) return;
      if (!sameWorkspace(local,next) && !await this.apply(next,local)) return;
      if (this.disposed) return;
      let parents = heads.map(h => h.id);
      if (publish) {
        const id = await this.transport.publish(next, parents);
        if (this.disposed) return;
        if (!id) throw new Error("Drive chưa xác nhận bản tải lên.");
        parents = [id];
      }
      await this.remember(next,parents);
    } catch(e) { this.emit({phase:"offline",message:String(e instanceof Error ? e.message : e)}); }
    finally {
      this.running = false;
      if (this.status.phase === "syncing") this.emit({phase:"idle",message:"Chờ lưu hoặc đóng form để tiếp tục đồng bộ"});
      const repeat = this.pending && this.status.phase !== "conflict" && this.status.phase !== "offline";
      this.pending = false;
      if (repeat && !this.disposed) void this.run();
    }
  }
}
