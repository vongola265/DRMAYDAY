import { useState, type FormEvent } from "react";
import { ApiError, send } from "./api";

export function JavaPasswordRecovery({ initialPhone, onBack }: { initialPhone: string; onBack: () => void }) {
  const [phone, setPhone] = useState(initialPhone);
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      if (step === "request") {
        await send("/auth/forgot-password", "POST", { phone });
        setStep("reset");
      } else {
        const password = String(values.get("new_password") ?? "");
        if (password !== values.get("confirm_password")) throw new Error("Hai mật khẩu chưa khớp.");
        await send("/auth/reset-password", "POST", { phone, otp: values.get("otp"), new_password: password });
        setStep("done");
      }
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 503
        ? "Dịch vụ SMS chưa khả dụng. Bạn có thể liên hệ quản trị viên để được hỗ trợ."
        : cause instanceof Error ? cause.message : "Không thể khôi phục mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") return <div className="java-recovery">
    <p role="status">Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.</p>
    <button type="button" className="btn primary" onClick={onBack}>Về đăng nhập</button>
  </div>;
  return <form aria-label="Khôi phục mật khẩu" className="java-recovery" key={step} onSubmit={submit}>
    <label htmlFor="login-phone">Số điện thoại</label>
    <input id="login-phone" name="phone" type="tel" autoComplete="tel-national" pattern="0[35789][0-9]{8}"
      value={phone} disabled={busy} onChange={event => { setPhone(event.target.value); setError(""); }} readOnly={step === "reset"} required />
    {step === "reset" && <>
      <p role="status">Nhập mã gồm 6 chữ số đã gửi qua SMS.</p>
      <label htmlFor="recovery-otp">Mã OTP</label>
      <input id="recovery-otp" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" disabled={busy} required />
      <label htmlFor="recovery-password">Mật khẩu mới</label>
      <input id="recovery-password" name="new_password" type="password" autoComplete="new-password" minLength={6} maxLength={64} disabled={busy} required />
      <label htmlFor="recovery-confirm">Xác nhận mật khẩu mới</label>
      <input id="recovery-confirm" name="confirm_password" type="password" autoComplete="new-password" minLength={6} maxLength={64} disabled={busy} required />
    </>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <button className="btn primary login-submit" disabled={busy}>
      {busy ? "Đang xử lý…" : step === "request" ? "Gửi mã OTP" : "Đặt lại mật khẩu"}
    </button>
    {step === "reset" && <button type="button" className="java-recovery-link" disabled={busy}
      onClick={() => { setError(""); setStep("request"); }}>Đổi số điện thoại hoặc gửi mã mới</button>}
    <button type="button" className="java-recovery-link" disabled={busy} onClick={onBack}>Về đăng nhập</button>
  </form>;
}
