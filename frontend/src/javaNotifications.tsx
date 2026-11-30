import { useState } from "react";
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
