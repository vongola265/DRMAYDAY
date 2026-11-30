import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { api, date, query, send } from "./api";
import { useAction, type Key } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

type Score = { id: Key; medical_record_id?: Key; score_date: string; hss7: Key; iss7: Key; uas7: Key; editable?: boolean };
type Week = { start_date: string; end_date: string; completed_days: Key; week_score: Key; severity_label: string; items: Score[] };
type Eligibility = { eligible: boolean | string; medical_record_id?: Key };
const todayInVietnam = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

function moveDays(value: string, days: number) {
  const result = new Date(value + "T00:00:00Z");
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function WeekChart({ patientId, today, revision, savedDay }: { patientId: Key; today: string; revision: number; savedDay: string }) {
  const [end, setEnd] = useState(today);
  useEffect(() => { if (savedDay) setEnd(savedDay); }, [savedDay, revision]);
  const result = useData(() => api<Week>("/uas7-scores/week/" + patientId + query({ start_date: end })), [patientId, end, revision]);
  const week = result.data?.end_date === end ? result.data : null;
  const count = Number(week?.completed_days ?? 0);
  const byDate = new Map(week?.items.map(score => [score.score_date, score]));
  return <section className="java-card java-week">
    <header className="java-panel-title">
      <h2>Tổng hợp 7 ngày</h2>
      {week && <span>{date(week.start_date)} – {date(week.end_date)}</span>}
    </header>
    <form className="java-week-controls" onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("week_end");
      if (typeof value === "string" && value && value <= today) setEnd(value);
    }}>
      <button type="button" className="btn secondary" aria-label="Lùi 7 ngày" onClick={() => setEnd(moveDays(end, -7))}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <label>Ngày kết thúc<input type="date" name="week_end" max={today} key={end} defaultValue={end} required /></label>
      <button className="btn primary">Xem tuần</button>
      <button type="button" className="btn secondary" aria-label="Tiến 7 ngày" disabled={end >= today}
        onClick={() => setEnd([moveDays(end, 7), today].sort()[0])}><ChevronRight size={18} aria-hidden="true" /></button>
    </form>
    {result.error ? <ErrorState error={result.error} retry={result.reload} /> : !week ? <Loading /> : <>
      <dl className="java-week-summary">
        <div><dt>Ngày đã ghi</dt><dd>{count}<small> / 7</small></dd></div>
        <div><dt>{count === 7 ? "Tổng điểm UAS7" : "Tổng điểm đã ghi"}</dt><dd>{count ? week.week_score : "—"}</dd></div>
        {count === 7 && <div><dt>Phân mức theo điểm</dt><dd>{week.severity_label}</dd></div>}
      </dl>
      <ol className="java-week-chart" aria-label="Điểm từng ngày trong khoảng đã chọn">
        {Array.from({ length: 7 }, (_, index) => {
          const value = moveDays(week.start_date, index), score = byDate.get(value);
          return <li key={value} aria-label={date(value) + (score ? ", " + score.uas7 + " điểm" : ", chưa ghi")}>
            <span>{score?.uas7 ?? "—"}</span>
            <div className="java-week-track" data-missing={!score} aria-hidden="true">
              {score && <div className="java-week-bar" style={{ height: Number(score.uas7) / 6 * 100 + "%" }} />}
            </div>
            <time dateTime={value}>{value.slice(8)}/{value.slice(5, 7)}</time>
          </li>;
        })}
      </ol>
    </>}
  </section>;
}

export function ScoreJournal({ patientId, editable, onPatient, onRecord }: {
  patientId: Key; editable: boolean; onPatient?: () => void; onRecord: (id: Key) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [day, setDay] = useState(todayInVietnam);
  const [hss, setHss] = useState("");
  const [iss, setIss] = useState("");
  const [saved, setSaved] = useState("");
  const [savedDay, setSavedDay] = useState("");
  const entry = useRef<HTMLFormElement>(null);
  const today = todayInVietnam();
  const data = useData(() => api<Score[]>("/uas7-scores/patient/" + patientId), [patientId, revision]);
  const eligibility = useData(() => editable ? api<Eligibility>("/uas7-scores/eligibility") : Promise.resolve(null), [editable]);
  const action = useAction();
  const record = eligibility.data?.medical_record_id;
  const canCreate = editable && record != null && [true, "true"].includes(eligibility.data!.eligible);
  const scores = data.data ?? [];
  const existing = scores.find(row => row.score_date === day);
  const previousHss = String(existing?.hss7 ?? "");
  const previousIss = String(existing?.iss7 ?? "");
  const canSave = existing ? editable && existing.editable : canCreate;
  useEffect(() => {
    setHss(previousHss);
    setIss(previousIss);
  }, [day, previousHss, previousIss]);
  function selectDay(value: string) {
    setDay(value);
    setSaved("");
  }
  function editDay(value: string) {
    selectDay(value);
    entry.current?.scrollIntoView({ block: "start" });
    entry.current?.querySelector("input")?.focus({ preventScroll: true });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || action.busy) return;
    setSaved("");
    void action.run(async () => {
      if (existing) await send("/uas7-scores/" + existing.id, "PUT", { hss7: hss, iss7: iss });
      else await send("/uas7-scores", "POST", { medical_record_id: String(record), score_date: day, hss7: hss, iss7: iss });
      setSaved((existing ? "Đã cập nhật điểm ngày " : "Đã lưu điểm ngày ") + date(day) + ".");
      setSavedDay(day);
      setRevision(value => value + 1);
    });
  }
  return <section className="java-page">
    <div className="java-heading"><div><h1>Nhật ký UAS7</h1>
      <p>{editable ? "Bạn tự ghi mức độ sẩn phù và ngứa mỗi ngày."
        : "Bệnh nhân BN-" + patientId + " tự ghi điểm. Bạn xem được kết quả từ bệnh án được phân công."}</p></div>
      {onPatient && <button className="btn secondary" onClick={onPatient}>Về hồ sơ bệnh nhân</button>}
    </div>
    <div className="java-uas-layout" data-readonly={!editable}>
      {editable && <form className="java-card java-form java-uas-entry" ref={entry} onSubmit={submit}>
          <h2><CalendarDays size={20} aria-hidden="true" />{existing ? "Điểm đã ghi theo ngày" : "Ghi điểm theo ngày"}</h2>
          {(existing?.medical_record_id ?? record) != null && <button className="java-inline-link" type="button"
            onClick={() => onRecord((existing?.medical_record_id ?? record)!)}>Mở bệnh án BA-{existing?.medical_record_id ?? record}</button>}
          <label>Ngày ghi điểm<input type="date" name="score_date" value={day} max={today} required disabled={action.busy}
            onInput={event => selectDay(event.currentTarget.value)} /></label>
          {eligibility.error && <ErrorState error={eligibility.error} retry={eligibility.reload} />}
          {canSave ? <>
            <div className="java-field-grid">
              {([[hss, setHss, "Mức độ sẩn phù"], [iss, setIss, "Mức độ ngứa"]] as const).map(([value, setter, label]) => (
                <label key={label}>{label}<select required disabled={action.busy} value={value} onChange={event => {
                  setter(event.target.value); setSaved("");
                }}>
                  <option value="">Chọn điểm</option>
                  {[0, 1, 2, 3].map(score => <option key={score} value={score}>{score}</option>)}
                </select></label>
              ))}
            </div>
            {hss && iss && <p>Tổng điểm ngày <strong>{Number(hss) + Number(iss)}/6</strong></p>}
            <button className="btn primary" disabled={action.busy || data.loading || !!data.error ||
              (!!existing && hss === previousHss && iss === previousIss)}>{action.busy ? "Đang lưu…" : existing ? "Lưu điểm đã sửa" : "Lưu điểm"}</button>
          </> : existing ? <p>Đã ghi <strong>{existing.uas7}/6</strong> điểm. Bạn có thể xem điểm sau khi bệnh án đóng.</p> :
            eligibility.loading || data.loading ? <Loading /> : !eligibility.error && <p>Có thể ghi điểm khi bác sĩ đã tiếp nhận bệnh án mề đay mạn.</p>}
          {saved && <p role="status">{saved}</p>}
          {action.error && <p role="alert" className="java-error">{action.error}</p>}
        </form>}
      <WeekChart patientId={patientId} today={today} revision={revision} savedDay={savedDay} />
    </div>
    <div className="java-card java-score-list">
      <header className="java-panel-title"><h2>Điểm đã ghi</h2><span>{scores.length} ngày</span></header>
      {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading && !data.data ? <Loading /> :
        scores.length ? <div className="java-score-table"><table><thead><tr><th scope="col">Ngày</th><th scope="col">Sẩn phù</th><th scope="col">Ngứa</th><th scope="col">Điểm ngày</th>{editable && <th scope="col">Sửa</th>}<th scope="col">Bệnh án</th></tr></thead>
          <tbody>{scores.map(row => <tr key={row.id}><td>{date(row.score_date)}</td><td>{row.hss7}</td>
            <td>{row.iss7}</td><td><strong>{row.uas7}</strong></td>
            {editable && <td>{row.editable ? <button className="java-inline-link" type="button" disabled={action.busy}
              aria-label={"Sửa điểm ngày " + date(row.score_date)} onClick={() => editDay(row.score_date)}>Sửa</button> : "—"}</td>}
            <td>{row.medical_record_id != null
              ? <button className="java-inline-link" type="button" onClick={() => onRecord(row.medical_record_id!)}>BA-{row.medical_record_id}</button> : "—"}</td>
          </tr>)}</tbody></table></div>
          : <p className="java-empty">Chưa ghi điểm UAS7.</p>}
    </div>
  </section>;
}
