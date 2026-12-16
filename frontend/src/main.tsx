/// <reference types="vite/client" />
import { JavaWorkspace } from "./javaWorkspace";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { JavaPasswordRecovery } from "./javaPasswordRecovery";
import { ArrowRight, CheckCircle2, ClipboardList, Eye, EyeOff, ExternalLink, FileText, LayoutDashboard, LoaderCircle, Users } from "lucide-react";
import { send } from "./api";
import "./styles.css";
function Logo() {
  return (
    <div className="brand">
      <img className="brand-mark" src="/icon.png?v=2" width={38} height={38} alt="" />
      <strong>DrMayDay</strong>
    </div>
  );
}

function WorkspacePreview() {
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    let active = true;
    let dispose: (() => void) | undefined;
    const path = new URL("/taste/moments/moments.js", window.location.origin).href;
    import(/* @vite-ignore */ path)
      .then(({ mount }) => active && mount(element))
      .then((moment) => {
        if (active) dispose = moment?.destroy;
        else moment?.destroy?.();
      })
      .catch(() => {});
    return () => {
      active = false;
      dispose?.();
    };
  }, []);
  return (
    <div
      ref={stage}
      className="login-visual hero__art"
      data-visual
      data-moment="cursor-spotlight"
      data-moment-opts='{"rest":[0.22,0.30],"radius":550}'
      role="img"
      aria-label="Các bước quản lý hồ sơ khám bệnh"
    >
      <div className="preview-position">
        <div className="app-frame preview-window">
          <div className="preview-window-bar">
            <span className="preview-dots">
              <i />
              <i />
              <i />
            </span>
            <span>DrMayDay / Bệnh án & phòng khám</span>
          </div>
          <div className="preview-window-body">
            <div className="preview-rail">
              <LayoutDashboard size={18} />
              <Users size={18} />
              <span>
                <ClipboardList size={18} />
              </span>
              <FileText size={18} />
            </div>
            <div className="preview-data">
              <strong className="preview-title">Hồ sơ bệnh án</strong>
              <div className="preview-table">
                <div className="preview-table-head">
                  <span>Quy trình khám</span>
                </div>
                {[
                  { label: "Tiếp nhận bệnh nhân", icon: Users },
                  { label: "Ghi thông tin khám", icon: ClipboardList },
                  { label: "Chốt bệnh án", icon: CheckCircle2 },
                ].map(({ label, icon: Icon }) => (
                  <div className="preview-row" key={label}>
                    <div className="person">
                      <span className="avatar small" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <strong>{label}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="preview-visit">
          <span className="preview-visit-icon">
            <ClipboardList size={21} />
          </span>
          <div>
            <strong>Phiên khám</strong>
            <small>Phiếu khám · Đơn thuốc · Xét nghiệm</small>
          </div>
        </div>
      </div>
    </div>
  );
}

function Login({
  onLogin,
  recovering = false,
  openRecovery,
}: {
  onLogin: (t: string) => void;
  recovering?: boolean;
  openRecovery?: (enabled: boolean) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false);
  const canRecover = !!openRecovery;
  useEffect(() => {
    const path = new URL("/taste/motion/motion.js", window.location.origin).href;
    import(/* @vite-ignore */ path).then(({ init }) => init()).catch(() => {});
  }, []);
  async function login(p: string, pw: string) {
    const compact = p.replace(/[\s().-]/g, "");
    const normalizedPhone = compact.startsWith("+84") ? "0" + compact.slice(3) : compact;
    setError("");
    setPhone(normalizedPhone);
    if (!/^0[0-9]{9}$/.test(normalizedPhone)) {
      setError("Nhập số điện thoại gồm 10 chữ số hoặc dùng đầu số +84.");
      return;
    }
    if (!pw) {
      setError("Nhập mật khẩu để đăng nhập.");
      return;
    }
    setBusy(true);
    try {
      const result = await send<{ token: string }>("/auth/login", "POST", {
        phone: normalizedPhone,
        password: pw,
      });
      if (!result?.token) throw new Error("Máy chủ chưa tạo được phiên đăng nhập. Bạn thử lại.");
      sessionStorage.setItem("drmayday.token", result.token);
      onLogin(result.token);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="login-header nav">
        <div className="wrap login-header-inner">
          <a className="skip-link" href="#login-phone">
            Đến biểu mẫu đăng nhập
          </a>
          <a
            className="login-home"
            href="/"
            aria-label="Trang đăng nhập DrMayDay"
          >
            <Logo />
          </a>
          <a
            className="login-docs"
            href="/docs"
            target="_blank"
            rel="noreferrer"
          >
            Tài liệu API <ExternalLink size={15} />
          </a>
        </div>
      </header>
      <main className="login-screen" id="top">
        <section
          className="hero hero--collage"
          aria-labelledby="login-title"
          data-enter
        >
          <div className="login-wrap wrap">
            <div className="login-layout hero-text grid">
              <div className="login-form-area hero__text">
                <div className="login-form">
                  <h1 id="login-title" data-enter-whole>{recovering ? "Quên mật khẩu" : <>
                    Quản lý<br className="login-break" /> khám bệnh
                  </>}</h1>
                  {recovering && <p>Khôi phục mật khẩu bằng số điện thoại đã đăng ký.</p>}
                  {recovering ? <JavaPasswordRecovery initialPhone={phone} onBack={() => openRecovery?.(false)} /> : <form
                    aria-label="Đăng nhập DrMayDay"
                    noValidate
                    onSubmit={(event) => {
                      event.preventDefault();
                      const fields = new FormData(event.currentTarget);
                      void login(String(fields.get("phone") ?? ""), String(fields.get("password") ?? ""));
                    }}
                  >
                    <label htmlFor="login-phone">Số điện thoại</label>
                    <input
                      id="login-phone"
                      name="phone"
                      type="tel"
                      autoComplete="username"
                      inputMode="tel"
                      required
                      value={phone}
                      disabled={busy}
                      onChange={(event) => { setPhone(event.target.value); setError(""); }}
                    />
                    <label htmlFor="login-password">Mật khẩu</label>
                    <div className="password-field">
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={password}
                        disabled={busy}
                        onChange={(event) => { setPassword(event.target.value); setError(""); }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={busy}
                        aria-label={
                          showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                        }
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? (
                          <EyeOff size={18} />
                        ) : (
                          <Eye size={18} />
                        )}
                      </button>
                    </div>
                    {error && (
                      <p className="inline-error" role="alert">
                        {error}
                      </p>
                    )}
                    <button
                      className="btn btn--primary primary login-submit"
                      disabled={busy}
                    >
                      {busy && <LoaderCircle className="spin" size={17} />}
                      {busy ? "Đang đăng nhập…" : "Đăng nhập"} <ArrowRight size={18} />
                    </button>
                  </form>}
                  {canRecover && !recovering && <div className="login-account-actions">
                    <button type="button" className="java-recovery-link"
                      onClick={() => { setError(""); setPassword(""); openRecovery?.(true); }}>Quên mật khẩu?</button>
                    <a className="java-recovery-link" href="/signup">Đăng ký tài khoản</a>
                  </div>}
                </div>
              </div>
              <WorkspacePreview />
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <JavaWorkspace logo={<Logo />} login={(onLogin, recovering, openRecovery) =>
    <Login onLogin={onLogin} recovering={recovering} openRecovery={openRecovery} />} />,
);
