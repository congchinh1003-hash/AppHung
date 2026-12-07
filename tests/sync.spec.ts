import { test, expect } from "@playwright/test";
import { SyncEngine, findHeads, canonical, type CloudVersion, type SyncMeta, type SyncTransport } from "../src/sync";
import { emptyWorkspace, demoWorkspace, type Workspace } from "../src/model";

const clone = <T>(v:T):T => JSON.parse(JSON.stringify(v));
class Cloud {
  records: (CloudVersion & {workspace:Workspace})[] = [];
  offline = false;
  readHook?: () => void;
  add(workspace:Workspace,parents:string[] = []) {
    const id = `v${this.records.length + 1}`;
    this.records.push({id,parents,workspace:clone(workspace),createdTime:new Date().toISOString()});
    return id;
  }
}
function machine(cloud:Cloud, initial = emptyWorkspace()) {
  const state = {workspace:clone(initial),meta:null as SyncMeta|null,backups:[] as Workspace[],applies:0};
  const transport:SyncTransport = {
    index: async () => {if(cloud.offline) throw new Error("offline"); return cloud.records.map(({workspace,...v}) => clone(v));},
    read: async id => {cloud.readHook?.(); return clone(cloud.records.find(v => v.id === id)!.workspace);},
    publish: async (w,p) => {if(cloud.offline) throw new Error("offline");return cloud.add(w,p);},
    metaLoad: async () => clone(state.meta),
    metaSave: async m => {state.meta = clone(m);},
    backup: async w => {state.backups.push(clone(w));},
  };
  const engine = new SyncEngine(transport,() => state.workspace,async (next,expected) => {
    if(canonical(expected) !== canonical(state.workspace)) return false;
    state.workspace = clone(next); state.applies++; return true;
  },() => {});
  return {state,engine,transport};
}

test("new computer downloads all workspace data; tasks, checklist and deletions propagate", async () => {
  const cloud = new Cloud(); const a = machine(cloud,demoWorkspace());
  a.state.workspace.tasks[0].items = [{id:"step",text:"Kiểm tra RAM",done:true}];
  a.state.workspace.tasks[0].remindAt = "2099-01-01T09:00";
  await a.engine.run();
  const b = machine(cloud); await b.engine.run();
  expect(b.state.workspace).toEqual(a.state.workspace);
  b.state.workspace.notes = [];
  await b.engine.run(); await a.engine.run();
  expect(a.state.workspace.notes).toEqual([]);
  expect(a.state.workspace.tasks[0].items?.[0].done).toBe(true);
  expect(cloud.records).toHaveLength(2);
  expect(a.state.backups).toHaveLength(1);
});

test("offline edits survive and upload after reconnect", async () => {
  const cloud = new Cloud(); const a = machine(cloud,demoWorkspace());
  await a.engine.run();
  cloud.offline = true; a.state.workspace.storeName = "Đổi khi mất mạng";
  await a.engine.run(); expect(a.engine.status.phase).toBe("offline");
  expect(a.state.workspace.storeName).toBe("Đổi khi mất mạng");
  cloud.offline = false; await a.engine.run();
  expect(a.engine.status.phase).toBe("synced");
  expect(cloud.records.at(-1)?.workspace.storeName).toBe("Đổi khi mất mạng");
});

test("two independently edited machines stop for resolution and retain old data", async () => {
  const cloud = new Cloud(); const a = machine(cloud,demoWorkspace()); await a.engine.run();
  const b = machine(cloud); await b.engine.run();
  a.state.workspace.notes[0].content = "Bản từ máy A"; await a.engine.run();
  b.state.workspace.notes[0].content = "Bản từ máy B"; await b.engine.run();
  expect(b.engine.status.phase).toBe("conflict");
  expect(b.state.workspace.notes[0].content).toBe("Bản từ máy B");
  expect(cloud.records).toHaveLength(2);
  await b.engine.run("local"); await a.engine.run();
  expect(a.state.workspace.notes[0].content).toBe("Bản từ máy B");
  expect(b.state.backups.at(-1)?.notes[0].content).toBe("Bản từ máy B");
  expect(cloud.records[1].workspace.notes[0].content).toBe("Bản từ máy A");
});

test("concurrent writers create branches, a chosen cloud version joins observed branches", async () => {
  const cloud = new Cloud(); const base = demoWorkspace(); const root = cloud.add(base);
  const a = clone(base); a.owner = "Máy A";
  const b = clone(base); b.owner = "Máy B";
  const first = cloud.add(a,[root]); const second = cloud.add(b,[root]);
  const m = machine(cloud,base); await m.engine.run();
  expect(m.engine.status.phase).toBe("conflict");
  await m.engine.run({version:first});
  expect(m.state.workspace.owner).toBe("Máy A");
  expect(cloud.records.at(-1)?.parents).toEqual([first,second]);
  expect(findHeads(cloud.records)).toHaveLength(1);
  expect(cloud.records).toHaveLength(4);
  expect(m.state.backups).toEqual([base]);
});

test("a new unseen branch invalidates a user's pending resolution", async () => {
  const cloud = new Cloud(); const root = cloud.add(demoWorkspace());
  const m = machine(cloud,{...demoWorkspace(),owner:"local"}); await m.engine.run();
  cloud.add({...demoWorkspace(),owner:"new remote"},[root]);
  await m.engine.run("local");
  expect(m.engine.status.phase).toBe("conflict");
  expect(m.engine.status.message).toContain("vừa có phiên bản mới");
  expect(cloud.records).toHaveLength(2);
});

test("restore an older snapshot creates a new version and preserves current data", async () => {
  const cloud = new Cloud(); const m = machine(cloud,demoWorkspace()); await m.engine.run();
  const old = cloud.records[0].id;
  m.state.workspace.tasks = []; await m.engine.run();
  await m.engine.run(); // Refresh history before explicit restore.
  await m.engine.run({version:old});
  expect(m.state.workspace.tasks).toHaveLength(5);
  expect(m.state.backups.at(-1)?.tasks).toHaveLength(0);
  expect(cloud.records).toHaveLength(3);
});

test("local edits during a download are not overwritten", async () => {
  const cloud = new Cloud(); cloud.add(demoWorkspace()); const m = machine(cloud);
  cloud.readHook = () => {m.state.workspace.owner = "Vừa gõ trên máy";};
  await m.engine.run();
  expect(m.engine.status.phase).toBe("conflict");
  expect(m.state.workspace.owner).toBe("Vừa gõ trên máy");
  expect(m.state.applies).toBe(0);
});

test("corrupt or missing ancestry and failed metadata saves never report synced", async () => {
  expect(() => findHeads([{id:"a",parents:["missing"],createdTime:""}])).toThrow();
  expect(() => findHeads([{id:"a",parents:["b"],createdTime:""},{id:"b",parents:["a"],createdTime:""}])).toThrow();
  const cloud = new Cloud(); const m = machine(cloud,demoWorkspace());
  m.transport.metaSave = async () => {throw new Error("disk full");};
  await m.engine.run();
  expect(m.engine.status.phase).toBe("offline");
  expect(m.state.workspace.tasks).toHaveLength(5);
  // Successful upload with a failed acknowledgement can safely be discovered next time.
  m.transport.metaSave = async meta => {m.state.meta = clone(meta);};
  await m.engine.run();
  expect(m.engine.status.phase).toBe("synced");
  expect(cloud.records).toHaveLength(1);
});

test("simultaneous uploads preserve both writers until a user resolves the branches", async () => {
  const cloud = new Cloud(); const a = machine(cloud,demoWorkspace()); await a.engine.run();
  const b = machine(cloud); await b.engine.run();
  a.state.workspace.owner = "Máy A sửa cùng lúc";
  b.state.workspace.owner = "Máy B sửa cùng lúc";
  await Promise.all([a.engine.run(),b.engine.run()]);
  expect(cloud.records).toHaveLength(3);
  expect(findHeads(cloud.records)).toHaveLength(2);
  await a.engine.run(); await b.engine.run();
  expect(a.engine.status.phase).toBe("conflict");
  expect(b.engine.status.phase).toBe("conflict");
  expect(a.state.workspace.owner).toBe("Máy A sửa cùng lúc");
  expect(b.state.workspace.owner).toBe("Máy B sửa cùng lúc");
});
