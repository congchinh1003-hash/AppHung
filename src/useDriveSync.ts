import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { googleStatus } from "./google";
import { SyncEngine, nativeTransport, type SyncStatus } from "./sync";
import type { Workspace } from "./model";

export function useDriveSync(data: Workspace | null, editing: boolean,
  current: () => Workspace | null,
  apply: (next:Workspace,expected:Workspace) => Promise<boolean>) {
  const [status,setStatus] = useState<SyncStatus>({phase:"idle",message:"Đồng bộ khả dụng trên desktop",lastSync:"",versions:[],heads:[]});
  const [email,setEmail] = useState("");
  const engine = useRef<SyncEngine | null>(null);
  const callbacks = useRef({current,apply,editing});
  callbacks.current = {current,apply,editing};
  const ready = !!data;
  useEffect(() => {
    if (!ready || !isTauri()) return;
    let active = true;
    void googleStatus().then(account => {
      if (!active || !account.connected) return;
      setEmail(account.email);
      engine.current = new SyncEngine(nativeTransport(account.email), () => callbacks.current.editing ? null : callbacks.current.current(),
        (next,expected) => callbacks.current.editing ? Promise.resolve(false) : callbacks.current.apply(next,expected), setStatus);
      if (!callbacks.current.editing) void engine.current.run();
    }).catch(e => {if(active) setStatus(s => ({...s,phase:"offline",message:String(e)}));});
    const check = () => { if (!callbacks.current.editing) void engine.current?.run(); };
    const timer = setInterval(check,60000);
    window.addEventListener("online",check);
    window.addEventListener("focus",check);
    return () => {active = false; clearInterval(timer); window.removeEventListener("online",check); window.removeEventListener("focus",check); engine.current?.dispose(); engine.current = null;};
  },[ready]);
  useEffect(() => {
    if (!data || editing) return;
    const timer = setTimeout(() => { if(engine.current?.status.phase !== "conflict") void engine.current?.run(); },2000);
    return () => clearTimeout(timer);
  },[data,editing]);
  return {status,email,
    markPending: () => {if(isTauri()) setStatus(s => s.phase === "conflict" ? s : {...s,phase:"idle",message:"Có thay đổi trên máy; chờ lưu thành công và đồng bộ"});},
    run: (choice?: "local" | {version:string}, expectedHeads?:string[]) => engine.current?.run(choice,expectedHeads)};
}
