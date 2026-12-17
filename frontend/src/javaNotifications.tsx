import { useEffect, useRef, useState } from "react";
import { Bell, Check, ChevronRight } from "lucide-react";
import { api, date, query, send } from "./api";
import { type Key, useAction } from "./javaCommon";
import { JavaPagination } from "./javaPatients";
import { RemoveButton } from "./javaLesions";
import { ErrorState, Loading, useData } from "./ui";

type Notification = { id: Key; record_id?: Key; title: string; created_at: string; read_at?: string };
type Inbox = { items: Notification[]; has_next: boolean; unread: number };

export function Notifications({ onRecord }: { onRecord: (id: Key, section?: "labs") => void }) {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const data = useData(() => api<Inbox>("/notifications" + query({ page, unread })), [page, unread]);
  const action = useAction();
  const inbox = data.data;
  useEffect(() => {
    if (inbox) window.dispatchEvent(new CustomEvent("notifications-unread", { detail: inbox.unread }));
  }, [inbox]);
  function mark(id?: Key) {
    return send(id == null ? "/notifications/read-all" : "/notifications/" + id + "/read", "PATCH");
  }
  return <section className="java-page">
    <header className="java-heading">
      <div><h1>Thông báo</h1>{inbox && <p>{inbox.unread} chưa đọc</p>}</div>
      {!!inbox?.unread && <button className="btn secondary" disabled={action.busy}
        onClick={() => void action.run(async () => { await mark(); setPage(1); data.reload(); })}>
        <Check size={17} /> Đánh dấu tất cả đã đọc
      </button>}
    </header>
    <section className="java-card java-inbox">
      <div className="java-record-filters" role="group" aria-label="Lọc thông báo">
        <button aria-pressed={!unread} onClick={() => { setUnread(false); setPage(1); }}>Tất cả</button>
        <button aria-pressed={unread} onClick={() => { setUnread(true); setPage(1); }}>Chưa đọc</button>
      </div>
      {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading || !inbox ? <Loading /> :
        !inbox.items.length ? <p className="java-empty">{unread ? "Không có thông báo chưa đọc." : "Chưa có thông báo."}</p> :
          <ul className="java-list">{inbox.items.map(row => <li key={row.id} data-unread={!row.read_at}>
            <Bell size={19} aria-hidden="true" />
            <div><h2>{row.title}</h2><p>{date(row.created_at)} · {row.read_at ? "Đã đọc" : "Chưa đọc"}</p></div>
            <div className="java-flow-actions">
              {row.record_id != null && <button className="btn secondary" disabled={action.busy}
                onClick={() => void action.run(async () => {
                  if (!row.read_at) await mark(row.id);
                  onRecord(row.record_id!, /xét nghiệm/i.test(row.title) ? "labs" : undefined);
                })}>{/xét nghiệm/i.test(row.title) ? "Mở xét nghiệm" : "Mở bệnh án"} <ChevronRight size={16} /></button>}
              {!row.read_at && <button className="btn secondary" disabled={action.busy}
                onClick={() => void action.run(async () => { await mark(row.id); if (unread && page > 1 && inbox.items.length === 1) setPage(page - 1); else data.reload(); })}>Đánh dấu đã đọc</button>}
              <RemoveButton label="Xóa thông báo" path={"/notifications/" + row.id} onSaved={() => {
                if (page > 1 && inbox.items.length === 1) setPage(page - 1);
                else data.reload();
              }} />
            </div>
          </li>)}</ul>}
      {action.error && <p className="inline-error" role="alert">{action.error}</p>}
      {(page > 1 || inbox?.has_next) && <JavaPagination page={page} next={!!inbox?.has_next} busy={data.loading} onPage={setPage} />}
    </section>
  </section>;
}

function ago(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (!(minutes >= 0)) return date(value);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return minutes + " phút trước";
  if (minutes < 24 * 60) return Math.floor(minutes / 60) + " giờ trước";
  if (minutes < 7 * 24 * 60) return Math.floor(minutes / 1440) + " ngày trước";
  return date(value);
}

export function NotificationBell({ onRecord, onAll }: {
  onRecord: (id: Key, section?: "labs") => void; onAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const announce = (unread: number) => window.dispatchEvent(new CustomEvent("notifications-unread", { detail: unread }));
  async function load() {
    try {
      const next = await api<Inbox>("/notifications" + query({ page: 1 }));
      setInbox(next); setError(""); announce(next.unread);
    } catch (e) { setError(e instanceof Error ? e.message : "Không tải được thông báo"); }
  }

  useEffect(() => {
    let active = true;
    const poll = () => api<Inbox>("/notifications" + query({ page: 1, unread: true }))
      .then(next => { if (active) setCount(next.unread); }, () => undefined);
    const update = (event: Event) => setCount(Number((event as CustomEvent<number>).detail) || 0);
    void poll();
    const timer = window.setInterval(poll, 60000);
    window.addEventListener("notifications-unread", update);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("notifications-unread", update); };
  }, []);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    void load();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Thao tác không thành công"); } finally { setBusy(false); }
  }
  const markOne = (id: Key) => send("/notifications/" + id + "/read", "PATCH");
  const items = inbox?.items.slice(0, 6) ?? [];

  return <div className="java-bell" ref={root}>
    <button ref={button} type="button" className="java-bell-button" aria-expanded={open} aria-haspopup="dialog" aria-controls="java-bell-panel"
      aria-label={count ? "Thông báo, " + count + " chưa đọc" : "Thông báo"} onClick={() => setOpen(value => !value)}>
      <Bell size={20} aria-hidden="true" />
      {count > 0 && <span className="java-bell-count" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
    </button>
    {open && <div id="java-bell-panel" className="java-bell-panel" role="dialog" aria-label="Thông báo gần đây" tabIndex={-1} ref={panel}>
      <header>
        <strong>Thông báo</strong>
        {!!inbox?.unread && <button type="button" className="java-inline-link" disabled={busy}
          onClick={() => void act(async () => { await send("/notifications/read-all", "PATCH"); await load(); })}>
          <Check size={15} aria-hidden="true" /> Đánh dấu đã đọc hết</button>}
      </header>
      {error ? <p className="java-bell-empty" role="alert">{error}</p> : !inbox ? <ul className="java-bell-list" aria-busy="true">
        {[0, 1, 2].map(i => <li key={i} className="java-bell-skeleton"><span /><span /></li>)}
      </ul> : !items.length ? <p className="java-bell-empty">Bạn chưa có thông báo nào.</p> :
        <ul className="java-bell-list">{items.map(row => <li key={row.id}>
          <button type="button" data-unread={!row.read_at} disabled={busy} onClick={() => void act(async () => {
            if (!row.read_at) await markOne(row.id);
            if (row.record_id != null) {
              setOpen(false);
              onRecord(row.record_id, /xét nghiệm/i.test(row.title) ? "labs" : undefined);
            }
            await load();
          })}>
            <span className="java-bell-dot" aria-hidden="true" />
            <span className="java-bell-text"><span>{row.title}</span>
              <small>{ago(row.created_at)}{row.read_at ? "" : " · Chưa đọc"}</small></span>
            {row.record_id != null && <ChevronRight size={16} aria-hidden="true" />}
          </button>
        </li>)}</ul>}
      <footer><button type="button" className="java-inline-link" onClick={() => { setOpen(false); onAll(); }}>
        Xem tất cả thông báo</button></footer>
    </div>}
  </div>;
}
