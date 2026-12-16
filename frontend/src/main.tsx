/// <reference types="vite/client" />
import { JavaWorkspace } from "./javaWorkspace";
import { JavaPasswordRecovery } from "./javaPasswordRecovery";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  FileText,
  Building2,
  ShieldCheck,
  UserRound,
  LogOut,
  Search,
  ArrowRight,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  ChevronRight,
  Eye,
  EyeOff,
} from "lucide-react";
import { api, send, type Row, type System } from "./api";
import { AppContext, Avatar, navigate, Loading, ErrorState } from "./ui";
import {
  Dashboard,
  Patients,
  Records,
  Catalog,
  UsersPage,
  Profile,
} from "./pages";
import { RecordDetail } from "./clinical";
import { Templates } from "./templates";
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
const nav = [
  {
    group: "Phòng khám",
    items: [
      {
        id: "dashboard",
        label: "Tổng quan",
        icon: LayoutDashboard,
        cap: "view_patients",
      },
      { id: "patients", label: "Bệnh nhân", icon: Users, cap: "view_patients" },
      {
        id: "records",
        label: "Bệnh án",
        icon: ClipboardList,
        cap: "view_patients",
      },
      {
        id: "templates",
        label: "Mẫu phiếu khám",
        icon: FileText,
        cap: "treat",
      },
    ],
  },
  {
    group: "Quản trị",
    items: [
      {
        id: "users",
        label: "Tài khoản",
        icon: UserRound,
        cap: "manage_system",
      },
      {
        id: "branches",
        label: "Chi nhánh",
        icon: Building2,
        cap: "manage_system",
      },
      {
        id: "departments",
        label: "Khoa / phòng ban",
        icon: Building2,
        cap: "manage_system",
      },
      {
        id: "rooms",
        label: "Phòng khám",
        icon: Building2,
        cap: "manage_system",
      },
      {
        id: "roles",
        label: "Vai trò",
        icon: ShieldCheck,
        cap: "manage_system",
      },
      {
        id: "permissions",
        label: "Quyền hạn",
        icon: ShieldCheck,
        cap: "manage_system",
      },
    ],
  },
];
function App() {
  const [system, setSystem] = useState<System | null>(null),
    [auth, setAuth] = useState(sessionStorage.getItem("drmayday.token")),
    [session, setSession] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [route, setRoute] = useState(window.location.hash.slice(2) || "dashboard"),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(""),
    [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const notify = (text: string, error = false) => setToast({ text, error });
  async function refreshSession() {
    const s = await api("/session");
    setSession(s);
  }
  useEffect(() => {
    api<System>("/capabilities")
      .then(setSystem)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!auth) {
      setSession(null);
      return;
    }
    let active = true;
    setError("");
    api("/session")
      .then((s) => {
        if (active) setSession(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [auth]);
  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem("drmayday.token");
      setAuth(null);
      setSession(null);
    };
    const hash = () => {
      setRoute(window.location.hash.slice(2) || "dashboard");
      setMobile(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("session-expired", expired);
    window.addEventListener("hashchange", hash);
    return () => {
      window.removeEventListener("session-expired", expired);
      window.removeEventListener("hashchange", hash);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!mobile) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobile(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobile]);
  async function logout() {
    try {
      await send("/auth/logout", "POST");
    } catch {
    } finally {
      sessionStorage.removeItem("drmayday.token");
      setMobile(false);
      setAuth(null);
      setSession(null);
    }
  }
  const [path, params = ""] = route.split("?"),
    [page, id] = path.split("/"),
    q = new URLSearchParams(params);
  if (!auth)
    return (
      <>
        <Login
          onLogin={(t) => {
            setAuth(t);
            navigate("dashboard");
          }}
        />
        {toast && (
          <div
            role="status"
            className={"toast " + (toast.error ? "error" : "")}
          >
            <span>{toast.text}</span>
            <button
              aria-label="Đóng thông báo trạng thái"
              onClick={() => setToast(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </>
    );
  if (error)
    return (
      <div className="boot-state">
        <ErrorState
          error={error}
          retry={() => {
            setError("");
            refreshSession().catch((e) => setError(e.message));
          }}
        />
        <button className="btn secondary" onClick={logout}>
          Quay lại đăng nhập
        </button>
      </div>
    );
  if (!session || !system) return <Loading />;
  const user = session.user,
    caps = session.capabilities as string[],
    admin = caps.includes("manage_system"),
    writable = system.database_read_only !== "true";
  const allowed = (cap: string) => admin || caps.includes(cap);
  const current = nav.flatMap((g) => g.items).find((n) => n.id === page);
  const authorized = page === "profile" || (current && allowed(current.cap));
  let content;
  if (!authorized)
    content = (
      <section className="panel">
        <div className="state">
          <LockKeyhole size={30} />
          <h2>Bạn chưa có quyền truy cập</h2>
          <p>Liên hệ quản trị viên để được cấp quyền cho chức năng này.</p>
          <button className="btn primary" onClick={() => navigate("profile")}>
            Đến hồ sơ cá nhân
          </button>
        </div>
      </section>
    );
  else if (page === "dashboard") content = <Dashboard />;
  else if (page === "patients")
    content = <Patients search={q.get("keyword") || ""} />;
  else if (page === "records")
    content = id ? (
      <RecordDetail id={id} />
    ) : (
      <Records status={q.get("status") || ""} />
    );
  else if (page === "templates") content = <Templates />;
  else if (page === "users") content = <UsersPage />;
  else if (page === "profile") content = <Profile />;
  else content = <Catalog resource={page} />;
  return (
    <AppContext.Provider
      value={{ user, caps, system, writable, notify, refreshSession }}
    >
      <div className="app-shell">
        <a
          href="#workspace-content"
          className="skip-link"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("workspace-content")?.focus();
          }}
        >
          Đến nội dung
        </a>
        {mobile && (
          <button
            className="sidebar-scrim"
            aria-label="Đóng menu"
            onClick={() => setMobile(false)}
          />
        )}
        <aside
          className={"sidebar " + (mobile ? "is-open" : "")}
          id="workspace-menu"
        >
          <div className="sidebar-head">
            <Logo />
            <button
              className="icon-btn mobile-toggle"
              aria-label="Đóng menu"
              onClick={() => setMobile(false)}
            >
              <X size={20} />
            </button>
          </div>
          <nav aria-label="Điều hướng chính">
            {nav.map((group) => {
              const items = group.items.filter((n) => allowed(n.cap));
              return items.length ? (
                <div className="nav-group" key={group.group}>
                  <span>{group.group}</span>
                  {items.map((n) => (
                    <a
                      href={"#/" + n.id}
                      key={n.id}
                      className={page === n.id ? "active" : ""}
                      aria-current={page === n.id ? "page" : undefined}
                      onClick={() => setMobile(false)}
                    >
                      <n.icon size={19} strokeWidth={1.7} />
                      <span>{n.label}</span>
                    </a>
                  ))}
                </div>
              ) : null;
            })}
          </nav>
          <div className="sidebar-bottom">
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="api-link"
            >
              <FileText size={15} /> Tài liệu API <ExternalLink size={13} />
            </a>
            <button
              className={
                "sidebar-user " + (page === "profile" ? "selected" : "")
              }
              onClick={() => navigate("profile")}
            >
              <Avatar small name={user.full_name} />
              <span>
                <strong>{user.full_name}</strong>
                <small>
                  {admin
                    ? "Quản trị viên"
                    : user.kind === "patient"
                      ? "Bệnh nhân"
                      : "Nhân viên y tế"}
                </small>
              </span>
              <ChevronRight size={15} />
            </button>
            <button className="logout" onClick={logout}>
              <LogOut size={15} /> Đăng xuất
            </button>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-btn mobile-toggle"
                aria-label="Mở menu"
                aria-expanded={mobile}
                aria-controls="workspace-menu"
                onClick={() => setMobile(true)}
              >
                <Menu size={21} />
              </button>
              <span>Không gian làm việc</span>
              <ChevronRight size={14} aria-hidden="true" />
              <strong>{current?.label || "Hồ sơ cá nhân"}</strong>
            </div>
            <div className="topbar-right">
              {allowed("view_patients") && (
                <form
                  className="topbar-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    navigate("patients?keyword=" + encodeURIComponent(search));
                  }}
                >
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Tìm bệnh nhân"
                    placeholder="Tìm bệnh nhân…"
                  />
                  <button
                    className="icon-btn search-submit"
                    type="submit"
                    aria-label="Tìm bệnh nhân"
                  >
                    <ArrowRight size={16} />
                  </button>
                </form>
              )}
              <button
                className="avatar-button"
                aria-label="Hồ sơ cá nhân"
                onClick={() => navigate("profile")}
              >
                <Avatar small name={user.full_name} />
              </button>
            </div>
          </header>
          <main
            className="main-content"
            id="workspace-content"
            tabIndex={-1}
            key={user.id + route}
          >
            {content}
          </main>
        </div>
        {toast && (
          <div
            role="status"
            className={"toast " + (toast.error ? "error" : "")}
          >
            {toast.error ? (
              <AlertCircle size={19} />
            ) : (
              <CheckCircle2 size={19} />
            )}
            <span>{toast.text}</span>
            <button
              aria-label="Đóng thông báo trạng thái"
              onClick={() => setToast(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  import.meta.env.VITE_MAYDAY_BACKEND === "java"
    ? <JavaWorkspace logo={<Logo />} login={(onLogin, recovering, openRecovery) =>
        <Login onLogin={onLogin} recovering={recovering} openRecovery={openRecovery} />} />
    : <App />,
);
