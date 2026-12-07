import { useEffect, useState } from "react";
import { googleDisconnect, googleStatus } from "./google";
import { LogOut, ShieldCheck } from "lucide-react";

export default function GoogleSettings() {
  const [email,setEmail] = useState("");
  const [confirm,setConfirm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {let active = true; void googleStatus().then(s => {if(active) setEmail(s.email);}).catch(e => {if(active) setError(String(e));});return () => {active = false;};},[]);
  return <section className="panel settings-panel">
    <div className="section-heading"><div><h2>Tài khoản Google</h2><p>{email || "Tài khoản đang đăng nhập"}</p></div><span className="google-symbol">G</span></div>
    <div className="info-inline"><ShieldCheck size={18}/><span>Google xác thực tài khoản qua trình duyệt. EasyNote không lưu mật khẩu Google.</span></div>
    <p>Lịch, Gmail và đồng bộ Drive sử dụng tài khoản này. Trạng thái và lịch sử dữ liệu nằm trong mục Đồng bộ Google Drive.</p>
    <button className="btn" disabled={busy} onClick={() => setConfirm(true)}><LogOut size={16}/>Đăng xuất Google</button>
    {confirm && <div role="alert"><p>Đăng xuất và khóa không gian làm việc? Dữ liệu trên máy được giữ lại. Hãy kiểm tra trạng thái đồng bộ trước khi chuyển máy.</p><div className="settings-buttons"><button className="btn" onClick={() => setConfirm(false)}>Hủy</button><button className="btn danger" disabled={busy} onClick={async () => {setBusy(true);try {await googleDisconnect();window.dispatchEvent(new Event("easynote-logout"));} catch(e) {setError(String(e));} finally {setBusy(false);}}}>Xác nhận đăng xuất</button></div></div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
