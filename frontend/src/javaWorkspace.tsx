import { useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ClipboardList, FileText, LogOut, UserRound, Users } from "lucide-react";
import { api, send, token } from "./api";
import { AccountSettings, PatientSignup } from "./javaAccount";
import { Administration } from "./javaAdministration";
import { roles, type Key, type Person } from "./javaCommon";
import { modulePaths, useJavaModule } from "./javaModuleRoutes";
import { JavaPatientDirectory, JavaPatientFile, JavaStaffProfile } from "./javaPatients";
import { PatientRecordAction, RecordWorkspace } from "./javaRecords";
import { NotificationBell, Notifications } from "./javaNotifications";
import { ScoreJournal } from "./javaUas7";
import { TemplateLibrary } from "./javaTemplates";
import { ErrorState, Loading, useData } from "./ui";

export function JavaWorkspace({ login, logo }: {
  login: (onLogin: (value: string) => void, recovery: boolean, openRecovery: (enabled: boolean) => void) => ReactNode;
  logo: ReactNode;
}) {
  const [sessionToken, setSessionToken] = useState(token);
  const [profileRevision, setProfileRevision] = useState(0);
  const { route, navigate, follow } = useJavaModule();
  const returnFromRecovery = useRef("/");
  const session = useData(async () => sessionToken
    ? { token: sessionToken, ...(await api<{ user: Person }>("/session")) }
    : null, [sessionToken]);

  useEffect(() => {
    const expire = () => { sessionStorage.removeItem("drmayday.token"); setSessionToken(null); };
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);

  async function logout() {
    try {
      await send("/auth/logout", "POST");
    } finally {
      sessionStorage.removeItem("drmayday.token");
      setSessionToken(null);
      navigate("/", true);
    }
  }

  function signedIn(next: string) {
    if (route.module === "recovery") navigate("/", true);
    setSessionToken(next);
  }
  function openRecovery(enabled: boolean) {
    if (enabled) {
      returnFromRecovery.current = location.pathname;
      navigate(modulePaths.recovery);
    } else navigate(returnFromRecovery.current, true);
  }
  if (route.module === "signup" && !sessionToken) return <PatientSignup />;
  if (!sessionToken || route.module === "recovery") return login(signedIn, route.module === "recovery", openRecovery);

  const person = session.data?.token === sessionToken ? session.data.user : undefined;
  if (!person) return <main className="java-wait">
    {session.error ? <><ErrorState error={session.error} retry={session.reload} />
      <button className="btn secondary" onClick={() => void logout()}>Về trang đăng nhập</button></> : <Loading />}
  </main>;

  const patient = person.kind === "patient";
  const doctor = ["bac_si", "doctor"].includes(person.role_name);
  const admin = person.role_name === "admin";
  const canCreateForPatient = ["bac_si", "doctor", "dieu_duong", "nurse"].includes(person.role_name);
  const canViewPatients = admin || canCreateForPatient;
  const module = admin && route.module === "records" && route.home ? "administration" : route.module;
  const homePath = admin ? modulePaths.administration : modulePaths.records;
  const recordPath = (id: Key, section = "exam", visitId?: Key) => modulePaths.records + "/" + id +
    (section === "exam" ? "" : "/" + section) + (visitId == null ? "" : "?visit=" + encodeURIComponent(visitId));
  const showPatient = (id: Key) => navigate(modulePaths.patients + "/" + id);
  const showScores = (id: Key) => navigate(modulePaths.scores + "/" + id);

  const entries = [
    { key: "records", label: patient ? "Bệnh án của tôi" : "Bệnh án", icon: ClipboardList, visible: true },
    { key: "patients", label: patient ? "Hồ sơ của tôi" : "Bệnh nhân", icon: Users, visible: patient || canViewPatients },
    { key: "profile", label: "Thông tin cá nhân", icon: UserRound, visible: true },
    { key: "scores", label: "Nhật ký UAS7", icon: Activity, visible: patient },
    { key: "templates", label: admin ? "Bộ câu hỏi sàng lọc" : "Mẫu bệnh án", icon: FileText, visible: admin || doctor },
    { key: "administration", label: "Quản trị", icon: Users, visible: admin },
  ] as const;
  const visible = entries.filter(entry => entry.visible);
  const hasAccess = (visible.some(entry => entry.key === module) || module === "notifications" || route.module === "scores" && doctor && !!route.id)
    && !((route.module === "patients" || route.module === "scores") && patient && route.id && route.id !== String(person.id));

  return <div className="java-workspace">
    <a className="skip-link" href="#java-content">Đến nội dung</a>
    <header className="java-header">
      <div className="java-width java-header-inner">
        <a href={homePath} aria-label="DrMayDay" onClick={event => follow(event, homePath)}>{logo}</a>
        <NotificationBell onAll={() => navigate(modulePaths.notifications)}
          onRecord={(id, section) => navigate(recordPath(id, section))} />
        <div className="java-identity"><strong>{person.full_name}</strong><span>{roles[person.role_name] ?? person.role_name}</span></div>
        <button className="btn secondary java-logout" onClick={() => void logout()}><LogOut size={17} /> Đăng xuất</button>
      </div>
    </header>
    <main id="java-content" className="java-width java-body">
      <nav className="java-nav" aria-label="Điều hướng chính">
        {visible.map(({ key, label, icon: Icon }) => <a key={key} href={modulePaths[key]}
          aria-current={module === key ? "page" : undefined} onClick={event => follow(event, modulePaths[key])}
          ref={module === key ? (link: HTMLAnchorElement | null) => link?.scrollIntoView?.({ block: "nearest", inline: "nearest" }) : undefined}>
          <Icon size={17} aria-hidden="true" /> {label}
        </a>)}
      </nav>
      {!hasAccess ? <section className="java-card">
        <h1>{module === "missing" ? "Không tìm thấy màn hình" : "Bạn chưa có quyền mở màn hình này"}</h1>
        <p><a className="btn secondary" href={homePath} onClick={event => follow(event, homePath)}>{admin ? "Về trang quản trị" : "Về bệnh án"}</a></p>
      </section> : <>
        {module === "records" && route.module === "records" && <RecordWorkspace person={person} selectedId={route.id} section={route.section} visitId={route.visitId}
          onSelect={(id, section, visitId) => navigate(recordPath(id, section, visitId))}
          onClearSelection={() => navigate(modulePaths.records, true)}
          onFindPatient={canCreateForPatient ? () => navigate(modulePaths.patients) : undefined}
          onPatient={patient || canViewPatients ? showPatient : undefined}
          onScores={patient ? () => navigate(modulePaths.scores) : doctor ? showScores : undefined} />}
        {route.module === "patients" && (patient ? <JavaPatientFile key={person.id} id={person.id} onRecord={(id, visit) => navigate(recordPath(id, "visits", visit ?? undefined))} onScores={() => navigate(modulePaths.scores)} /> : <>
          <div hidden={route.id !== undefined}><JavaPatientDirectory onSelect={showPatient} /></div>
          {route.id && <JavaPatientFile key={route.id} id={route.id} onBack={() => navigate(modulePaths.patients)}
            showActiveRecords={doctor}
            onRecord={(id, visit) => navigate(recordPath(id, visit === undefined ? "exam" : "visits", visit ?? undefined))}
            onScores={doctor ? () => showScores(route.id!) : undefined}
            recordAction={canCreateForPatient ? selected => <PatientRecordAction patient={selected}
              onSaved={id => navigate(recordPath(id))} /> : undefined} />}
        </>)}
        {module === "profile" && <section className="java-page">
          {patient ? <div className="java-heading"><h1>Thông tin cá nhân</h1></div> :
            <JavaStaffProfile key={profileRevision} staffId={person.id} role={roles[person.role_name] ?? person.role_name} />}
          <AccountSettings patient={patient} onSaved={() => { setProfileRevision(revision => revision + 1); session.reload(); }} />
        </section>}
        {route.module === "scores" && <ScoreJournal key={route.id ?? person.id}
          patientId={route.id ?? person.id} editable={patient} onPatient={route.id && !patient ? () => showPatient(route.id!) : undefined}
          onRecord={id => navigate(recordPath(id))} />}
        {module === "notifications" && <Notifications onRecord={(id, section) => navigate(recordPath(id, section))} />}
        {module === "administration" && <Administration />}
        {module === "templates" && <TemplateLibrary admin={admin} />}
      </>}
    </main>
  </div>;
}
