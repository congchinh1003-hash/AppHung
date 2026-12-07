import { useRef, useState } from "react";
import { Cloud, RefreshCw, History, Download } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { nativeTransport, type SyncStatus } from "./sync";
import type { Workspace } from "./model";

export default function SyncSettings({status,email,run,workspace}: {
  status:SyncStatus; email:string; run:(choice?:"local"|{version:string},expectedHeads?:string[])=>unknown; workspace:Workspace;
}) {
  const [confirm,setConfirm] = useState<"local"|{version:string}|null>(null);
  const [preview,setPreview] = useState<Workspace|null>(null);
  const [error,setError] = useState("");
  const requestId = useRef(0);
  const selectedHeads = useRef<string[]>([]);
  const busy = status.phase === "syncing";
  const download = (data:Workspace) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const a = document.createElement("a"); a.href = url; a.download = `easynote-before-sync-${new Date().toISOString().slice(0,10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  const choose = async (choice:"local"|{version:string}) => {
    const id = ++requestId.current;
    selectedHeads.current = status.heads.map(v => v.id);
    setError(""); setPreview(null); setConfirm(choice);
    try {const next = choice === "local" ? workspace : await nativeTransport(email).read(choice.version); if(id === requestId.current) setPreview(next);}
    catch(e) {if(id === requestId.current) setError(String(e));}
  };
  return <section className="panel settings-panel sync-settings">
    <div className="section-heading"><div><h2>Đồng bộ Google Drive</h2><p>{email || "Theo tài khoản Google đang đăng nhập"}</p></div><Cloud size={22}/></div>
    <p>Công việc, checklist, ghi chú, dự án, lịch nhắc và biên bản họp tự đồng bộ giữa các máy dùng cùng tài khoản. Giao diện và kênh thông báo được cài riêng trên từng máy.</p>
    <div className={`sync-status ${status.phase}`} role="status"><i/>{status.message}</div>
    {status.lastSync && <p>Lần thành công gần nhất: {new Date(status.lastSync).toLocaleString("vi-VN")}</p>}
    <div className="settings-buttons"><button className="btn primary" disabled={!isTauri() || busy} onClick={() => run()}><RefreshCw size={16} className={busy ? "spin" : ""}/>Đồng bộ ngay</button><button className="btn" onClick={() => download(workspace)}><Download size={16}/>Tải bản sao máy này</button></div>
    {status.phase === "conflict" && <div className="sync-conflict"><h3>Cần chọn phiên bản dùng tiếp</h3><p>EasyNote chưa ghi đè dữ liệu. Chọn bản trên máy này hoặc một bản Drive bên dưới. Các phiên bản cũ trên Drive và bản sao an toàn trên máy vẫn được giữ; việc bị xóa trong bản đã chọn cũng áp dụng sang các máy khác.</p><button className="btn" onClick={() => void choose("local")}>Dùng dữ liệu máy này</button>
      {status.heads.map(v => <div className="sync-version" key={v.id}><span>Bản Drive · {new Date(v.createdTime).toLocaleString("vi-VN")}<small>{v.id.slice(-10)}</small></span><button className="btn" onClick={() => void choose({version:v.id})}>Dùng bản Drive này</button></div>)}
    </div>}
    {confirm && <div className="sync-confirm" role="alert"><h3>{confirm === "local" ? "Dùng dữ liệu máy này để đồng bộ?" : "Khôi phục dữ liệu từ phiên bản Drive này?"}</h3><p>Đây là chọn toàn bộ không gian làm việc. Các thay đổi ở phiên bản khác không tự gộp. Một bản sao dữ liệu hiện tại sẽ được lưu trước khi thay thế.</p>
      {preview ? <><p><strong>{preview.storeName}</strong> · {preview.tasks.length} công việc · {preview.notes.length} ghi chú · {preview.projects.length} dự án · {preview.checklists.length} checklist · {preview.meetings.length} biên bản · {preview.reminders.length} lịch nhắc</p><p>Công việc: {preview.tasks.slice(0,5).map(t => t.title).join("; ") || "Trống"}</p><button className="text-btn" onClick={() => download(preview)}>Tải phiên bản này để kiểm tra</button></> : <p>{error || "Đang tải bản xem trước…"}</p>}
      <div className="settings-buttons"><button className="btn" onClick={() => {requestId.current++;setConfirm(null);}}>Hủy</button><button className="btn primary" disabled={busy || !preview} onClick={() => {void run(confirm,selectedHeads.current);setConfirm(null);}}>Xác nhận phiên bản</button></div></div>}
    <details><summary><History size={15}/> Lịch sử phiên bản ({status.versions.length})</summary><p>Các bản đồng bộ được giữ trên Drive để khôi phục. Mỗi lần khôi phục tạo phiên bản mới, giữ lại lịch sử trước đó.</p>
      {[...status.versions].sort((a,b) => b.createdTime.localeCompare(a.createdTime)).slice(0,30).map(v => <div className="sync-version" key={v.id}><span>{new Date(v.createdTime).toLocaleString("vi-VN")}<small>{v.id.slice(-10)}</small></span><button className="btn" disabled={busy} onClick={() => void choose({version:v.id})}>Khôi phục bản này</button></div>)}
      {status.versions.length > 30 && <p>Đang hiển thị 30 phiên bản gần nhất. Các bản cũ hơn vẫn được giữ trên Drive.</p>}
    </details>
    <p>Thiết lập một lần: bật Google Drive API trong dự án Google Cloud. Tài khoản đã kết nối trước đây cần đăng xuất và đăng nhập lại để cấp quyền dữ liệu ứng dụng Drive. Các máy cần dùng cấu hình OAuth thuộc cùng dự án Google Cloud.</p>
    <p>Drive lưu trong thư mục dữ liệu riêng của ứng dụng, không hiện như tài liệu thông thường trong My Drive. Mất mạng: lưu trên máy và tự thử lại khi có mạng hoặc mỗi phút. Đăng nhập lúc mở app vẫn cần mạng.</p>
  </section>;
}
