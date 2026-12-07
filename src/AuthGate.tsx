import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ShieldCheck, LoaderCircle, StickyNote } from "lucide-react";
import { desktopGoogle, googleConnect, googleCancel, type GoogleStatus } from "./google";
import { useTheme } from "./theme";

export default function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(false);
  const [busy, setBusy] = useState(desktopGoogle());
  const [error, setError] = useState("");
  useTheme(!session);
  useEffect(() => {
    let active = true;
    const logout = () => {setSession(false);};
    window.addEventListener("easynote-logout", logout);
    const unlisten = desktopGoogle() ? listen("auth:logout", logout) : Promise.resolve(() => {});
    if (desktopGoogle()) void invoke<GoogleStatus>("google_session").then(s => {if(active) setSession(s.connected);}).catch(e => {if(active) setError(String(e));}).finally(() => {if(active) setBusy(false);});
    return () => {active = false; window.removeEventListener("easynote-logout", logout); void unlisten.then(f => f());};
  }, []);
  if (session) return <>{children}</>;
  return <main className="auth-page"><div className="auth-card">
    <div className="auth-brand"><StickyNote size={28}/><strong>EasyNote</strong></div>
      <span className="auth-eyebrow">KHÔNG GIAN LÀM VIỆC CỦA BẠN</span><h1>Mọi việc gọn gàng.<br/>Mỗi ngày nhẹ nhàng.</h1><p>Quản lý công việc, ghi chú và lịch hẹn trong một không gian. Đăng nhập Google để bắt đầu.</p>
      <button className="btn primary auth-login" disabled={busy || !desktopGoogle()} onClick={async () => {setBusy(true); setError(""); try {const s = await googleConnect(); if (!s.connected) throw new Error("Google chưa xác nhận đăng nhập."); setSession(true);} catch(e) {setError(String(e));} finally {setBusy(false);}}}>{busy ? <LoaderCircle size={20} className="spin"/> : <span className="google-symbol">G</span>}{busy ? "Đang xác thực với Google…" : "Đăng nhập bằng Google"}</button>
      {busy && <button className="text-btn" onClick={() => void googleCancel().catch(e => setError(String(e)))}>Hủy đăng nhập</button>}
      {!desktopGoogle() && <p className="auth-hint">Hãy mở bản EasyNote desktop để đăng nhập Google. Bản xem thử trình duyệt không truy cập dữ liệu công việc.</p>}
      <div className="info-inline"><ShieldCheck size={18}/><span>Phiên đăng nhập được kiểm tra với Google khi mở ứng dụng.</span></div>
    {error && <p className="google-error" role="alert">{error}</p>}
  </div></main>;
}
