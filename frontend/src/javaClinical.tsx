import { ArrowRight, CalendarDays, FlaskConical, Pill, Plus, Stethoscope, FileText, Image, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RecordAttachments, RecordLesions } from "./javaLesions";
import { RecordAnswers } from "./javaRecordForms";
import { type Person } from "./javaCommon";
import { api, date, send } from "./api";
import { type ClinicalSection } from "./javaModuleRoutes";
import { ErrorState, Loading, useData } from "./ui";

type Key = string | number;
type Notes = { examination?: string; diagnosis?: string; instructions?: string; follow_up_date?: string };
type Visit = Omit<Notes, "examination"> & {
  id: Key | null; number: number; visit_date: string; doctor_name: string; doctor_id?: Key; summary?: string;
};
type Prescription = { id: Key; visit_id?: Key; date: string; notes?: string; items: { item_id: Key; medicine: string; dosage: string; duration: string; frequency?: string }[] };
type Lab = { id: Key; visit_id?: Key; performed_at?: string; wbc?: number; crp?: number; ige?: number; other_tests?: string; notes?: string };
type LabItem = { id: Key; test_name: string; result_id?: Key };
type LabRequest = { id: Key; visit_id?: Key; notes?: string; created_at: string; test_items: LabItem[] };
type Clinical = { visits: Visit[]; prescriptions: Prescription[]; labs: Lab[] };
const tabs = [["exam", "Khám lâm sàng", Stethoscope], ["answers", "Phiếu khám", FileText],
  ["visits", "Lịch sử phiên khám", CalendarDays], ["prescriptions", "Đơn thuốc", Pill], ["labs", "Xét nghiệm", FlaskConical], ["lesions", "Tổn thương", ScanLine], ["attachments", "Ảnh hồ sơ", Image]] as const;
const LAB_METRICS: { key: "wbc" | "crp" | "ige"; label: string; unit: string; low?: number; high: number }[] = [
  { key: "wbc", label: "Bạch cầu (WBC)", unit: "G/L", low: 4, high: 10 },
  { key: "crp", label: "CRP", unit: "mg/L", high: 5 },
  { key: "ige", label: "IgE toàn phần", unit: "IU/mL", high: 100 },
];
function labFlag(value: number, metric: { low?: number; high?: number }) {
  if (metric.high != null && value > metric.high) return "Cao";
  if (metric.low != null && value < metric.low) return "Thấp";
  return "";
}
const MEDICINES = ["Fexofenadine 180mg", "Cetirizine 10mg", "Levocetirizine 5mg", "Loratadine 10mg", "Desloratadine 5mg",
  "Bilastine 20mg", "Rupatadine 10mg", "Montelukast 10mg", "Prednisolone 5mg", "Methylprednisolone 16mg"];
const FREQUENCIES = ["1 lần/ngày", "2 lần/ngày", "Tối trước khi ngủ", "Khi ngứa nhiều"];
const DURATIONS = ["7 ngày", "14 ngày", "1 tháng", "3 tháng"];
const notes = [["examination", "Nội dung khám lâm sàng"],
  ["diagnosis", "Chẩn đoán"], ["instructions", "Dặn dò"]] as const;

export function JavaClinical({ record, editable, tab, onTab, onSaved, onComplete, person, recordType, status, template,
  visitId, assignedDoctor }: {
  record: Notes & { medical_record_id: Key }; editable: boolean; tab: ClinicalSection;
  person: Person; recordType: string; status: string; template?: string; visitId?: Key;
  assignedDoctor: boolean; onTab: (tab: ClinicalSection, visitId?: Key) => void;
  onSaved: () => void; onComplete: () => void;
}) {
  const path = "/workspace/records/" + record.medical_record_id;
  const needsClinical = ["exam", "visits", "prescriptions", "labs"].includes(tab);
  const needsRequests = ["visits", "labs"].includes(tab);
  const data = useData(() => needsClinical ? api<Clinical>(path + "/clinical") : Promise.resolve(null), [path, needsClinical]);
  const requests = useData(() => needsRequests ? api<LabRequest[]>(path + "/lab-requests") : Promise.resolve(null), [path, needsRequests]);
  const [followUp, setFollowUp] = useState(false);
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Notes>>({});
  const [labTarget, setLabTarget] = useState("");
  const [labFormOpen, setLabFormOpen] = useState(false);
  const labEditor = useRef<HTMLDivElement>(null);
  const patient = person.kind === "patient";
  const completed = ["done", "completed"].includes(status);
  const canEditMedia = editable || patient && !["done", "completed", "cancelled"].includes(status);
  const visits = data.data?.visits ?? [];
  const latest = visits[0];
  const hasWrittenVisit = !!latest?.summary;
  const sameVisit = (value?: Key | null) => value != null && String(value) === String(visitId);
  const visibleVisits = visitId == null ? visits : visits.filter(visit => sameVisit(visit.id));
  const selectedVisit = visits.find(visit => sameVisit(visit.id));
  const scoped = <T extends { visit_id?: Key },>(rows?: T[]) =>
    (rows ?? []).filter(row => visitId == null || sameVisit(row.visit_id));
  const inCurrentVisit = visitId == null || sameVisit(latest?.id);
  const canOrder = editable && inCurrentVisit;
  const activeRequests = scoped(requests.data ?? []);
  const pendingItems = activeRequests.flatMap(request => request.test_items.filter(item => item.result_id == null)
    .map(item => ({ ...item, request: request.id })));
  const canSaveResults = recordType !== "TUY_CHINH" && canOrder || assignedDoctor && (editable || completed) && !!pendingItems.length;
  const visitLabel = (id?: Key) => visits.find(visit => id != null && String(visit.id) === String(id))?.number;
  const draftKey = String(latest?.id ?? "first") + (followUp ? "-new" : "");
  function clearDraft() {
    setDrafts(previous => {
      const next = { ...previous };
      delete next[draftKey];
      return next;
    });
  }
  function go(next: ClinicalSection, id?: Key) {
    setNotice("");
    setLabTarget("");
    onTab(next, id);
  }
  function editCurrent() {
    setFollowUp(false);
    go("exam");
  }
  function selectLabItem(item: Key) {
    setLabTarget(String(item));
    setLabFormOpen(true);
    requestAnimationFrame(() => {
      labEditor.current?.scrollIntoView({ block: "start", behavior: "instant" });
      labEditor.current?.querySelector("select")?.focus({ preventScroll: true });
    });
  }

  return <div className="java-clinical">
    <nav aria-label="Nội dung bệnh án" className="java-clinical-tabs">
      {tabs.filter(([id]) => (id !== "lesions" || recordType === "MAN") && (id !== "answers" || recordType === "TUY_CHINH")).map(([id, label, Icon]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined}
        onClick={() => go(id)}><Icon size={16} aria-hidden="true" /> {label}</button>)}
    </nav>
    {notice && <p className="java-care-notice" role="status">{notice}</p>}
    {tab === "answers" ? <RecordAnswers record={record.medical_record_id} patient={patient} onExam={() => go("exam")} />
      : tab === "lesions" ? recordType === "MAN" ?
        <RecordLesions record={record.medical_record_id} patient={patient} editable={canEditMedia} /> :
        <p className="java-empty">Theo dõi đợt tổn thương dành cho bệnh án mề đay mạn. Bạn có thể ghi ảnh ở mục Ảnh hồ sơ.</p>
      : tab === "attachments" ? <RecordAttachments record={record.medical_record_id} actorId={person.account_id ?? person.id} editable={canEditMedia} />
      : data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading || !data.data ? <Loading /> : <>
      {tab === "exam" && (editable ? <ExamForm key={draftKey}
        value={{ ...(followUp ? {} : latest ? { examination: latest.summary ?? undefined, diagnosis: latest.diagnosis ?? undefined,
          instructions: latest.instructions ?? undefined, follow_up_date: latest.follow_up_date ?? undefined } : record), ...drafts[draftKey] }}
        onChange={(key, value) => setDrafts(previous => ({ ...previous, [draftKey]: { ...previous[draftKey], [key]: value } }))}
        latest={latest} followUp={followUp} template={template} onOpenAnswers={() => go("answers")}
        onCancelFollowUp={() => { clearDraft(); setFollowUp(false); go("visits"); }} onVisitList={() => go("visits")} onTab={go}
        save={async (form, completing) => {
          const fields = Object.fromEntries([...notes.map(([key]) => key), "follow_up_date"]
            .map(key => [key, String(form.get(key) ?? "").trim() || null]));
          if (!fields.examination) throw new Error("Nhập nội dung khám lâm sàng.");
          const url = completing ? "/complete" : followUp ? "/visits" : "/examination";
          const saved = await send<{ visit_id: Key }>(path + url, completing || followUp ? "POST" : "PUT",
            { ...fields, visit_id: latest?.id ?? null });
          onSaved();
          if (completing) onComplete();
          clearDraft();
          data.reload();
          setFollowUp(false);
          const at = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
          setNotice(completing ? "Đã hoàn tất bệnh án lúc " + at + ". Phiên khám đã lưu vào lịch sử."
            : "Đã lưu phiên khám lúc " + at + " vào lịch sử bệnh nhân.");
          onTab("visits", saved.visit_id);
        }} /> : <><div className="java-answers-header">
          <div><h3>Nội dung khám</h3><p>{completed ? "Bệnh án đã hoàn tất." : "Bác sĩ phụ trách sẽ ghi nội dung khám."}</p></div>
          <button type="button" className="btn secondary" onClick={() => go("visits")}>Xem lịch sử phiên khám</button>
        </div><VisitNotes visit={latest ?? { ...record, summary: record.examination }} /></>)}
      {tab === "visits" && <>
        <header className="java-answers-header"><div><h3>Lịch sử phiên khám</h3>
          <p>{visits.length ? visits.length + " phiên trong bệnh án BA-" + record.medical_record_id :
            "Phiên đầu tiên xuất hiện ở đây sau khi lưu nội dung khám."}</p></div>
          <div className="java-clinical-actions">
            {visitId != null && <button type="button" className="btn secondary" onClick={() => go("visits")}>Xem tất cả phiên</button>}
            {editable && <button type="button" className="btn primary" onClick={() => {
              setFollowUp(hasWrittenVisit); setNotice(""); onTab("exam");
            }}>{hasWrittenVisit ? "Ghi phiên tái khám" : "Ghi nội dung phiên khám"}</button>}
          </div>
        </header>
        <ClinicalList empty={visitId == null ? "Chưa có phiên khám." : "Phiên khám này không thuộc bệnh án."} entries={visibleVisits.map(visit => {
          const count = (rows: { visit_id?: Key }[]) => rows.filter(row => visit.id != null && String(row.visit_id) === String(visit.id)).length;
          const orders = count(data.data!.prescriptions), labCount = count(requests.data ?? []), results = count(data.data!.labs);
          return <section key={visit.id ?? "legacy"} className="java-visit-card">
            <header className="java-clinical-item-title">
              <span className="java-mini-icon"><CalendarDays size={17} aria-hidden="true" /></span>
              <div><h3>Phiên khám {visit.number}</h3><p>{date(visit.visit_date)} · {visit.doctor_name}</p></div>
            </header>
            <VisitNotes visit={visit} />
            <div className="java-clinical-actions">
              {editable && visit === latest && <button className="btn secondary" onClick={editCurrent}>
                {visit.summary ? "Sửa nội dung phiên này" : "Ghi nội dung phiên này"}</button>}
              {(orders > 0 || editable && visit === latest) && <button className="btn secondary" onClick={() => go("prescriptions", visit.id ?? undefined)}>
                {orders > 0 ? "Xem đơn thuốc (" + orders + ")" : "Kê đơn thuốc"}</button>}
              {(labCount + results > 0 || editable && visit === latest) && <button className="btn secondary" onClick={() => go("labs", visit.id ?? undefined)}>
                {labCount + results > 0 ? "Xem xét nghiệm" : "Chỉ định xét nghiệm"}</button>}
            </div>
          </section>;
        })} />
      </>}
      {selectedVisit && ["prescriptions", "labs"].includes(tab) && <div className="java-care-context">
        <strong>Phiên khám {selectedVisit.number} · {date(selectedVisit.visit_date)}</strong>
        <button type="button" className="java-inline-link" onClick={() => go("visits", selectedVisit.id ?? undefined)}>Xem nội dung phiên</button>
        <button type="button" className="java-inline-link" onClick={() => go(tab)}>Xem toàn bệnh án</button>
      </div>}
      {tab === "prescriptions" && <><ClinicalList empty="Chưa có đơn thuốc." entries={scoped(data.data.prescriptions).map(order =>
        <section key={order.id}><header className="java-clinical-item-title">
          <span className="java-mini-icon"><Pill size={17} aria-hidden="true" /></span>
          <div><h3>Đơn thuốc</h3><p>{date(order.date)} · {order.items.length} mục{visitLabel(order.visit_id) != null && " · Phiên " + visitLabel(order.visit_id)}</p></div>
        </header>
          <div className="java-rx-table"><table>
            <thead><tr><th scope="col">Thuốc</th><th scope="col">Liều dùng</th><th scope="col">Tần suất</th><th scope="col">Thời gian</th></tr></thead>
            <tbody>{order.items.map(line => <tr key={line.item_id}><th scope="row">{line.medicine}</th>
              <td data-label="Liều dùng">{line.dosage || "—"}</td><td data-label="Tần suất">{line.frequency || "—"}</td>
              <td data-label="Thời gian">{line.duration || "—"}</td></tr>)}</tbody>
          </table></div>{order.notes && <p className="java-rx-note">Ghi chú: {order.notes}</p>}
        </section>)} />
        {canOrder && <PrescriptionForm save={async payload => {
          await send(path + "/prescriptions", "POST", { ...payload, visit_id: latest?.id ?? null }); data.reload();
        }} />}
      </>}
      {tab === "labs" && <>
        <div className="java-editor">
          <h3>Chỉ định xét nghiệm</h3>
          {requests.error ? <ErrorState error={requests.error} retry={requests.reload} /> : requests.loading ? <Loading /> :
            activeRequests.length ? <ul className="java-list">{activeRequests.map(request => <li key={request.id}>
              <strong>Phiếu #{request.id}</strong> · <small>{date(request.created_at)}{visitLabel(request.visit_id) != null && " · Phiên " + visitLabel(request.visit_id)} · {request.test_items.filter(item => item.result_id != null).length}/{request.test_items.length} đã có kết quả</small>
              {request.notes && <p>{request.notes}</p>}
              <ul className="java-list">{request.test_items.map(item => <li className="java-flow-actions" key={item.id}>
                <span>{item.test_name}</span>
                <span className="java-status" data-status={item.result_id ? "completed" : "pending"}>
                  {item.result_id ? "Đã có kết quả" : "Chờ kết quả"}
                </span>
                {item.result_id != null && <a className="java-inline-link" href={"#lab-result-" + item.result_id}>Xem kết quả</a>}
                {item.result_id == null && canSaveResults && <button className="java-inline-link" type="button"
                  onClick={() => selectLabItem(item.id)}>Ghi kết quả</button>}
              </li>)}</ul>
            </li>)}</ul> : <p className="java-empty">Chưa có chỉ định xét nghiệm.</p>}
          {canOrder && <details><summary>Tạo chỉ định xét nghiệm</summary>
            <LabRequestForm catalogPath={path + "/lab-catalog"} save={async body => {
              await send(path + "/lab-requests", "POST", { ...body, visit_id: latest?.id ?? null });
              data.reload(); requests.reload();
            }} />
          </details>}
        </div>
        <ClinicalList empty="Chưa có kết quả xét nghiệm." entries={scoped(data.data.labs).map(lab =>
        <section key={lab.id} id={"lab-result-" + lab.id} tabIndex={-1}><header className="java-clinical-item-title">
          <span className="java-mini-icon"><FlaskConical size={17} aria-hidden="true" /></span>
          <div><h3>Kết quả xét nghiệm</h3>{lab.performed_at && <p>{date(lab.performed_at)}{visitLabel(lab.visit_id) != null && " · Phiên " + visitLabel(lab.visit_id)}</p>}</div>
        </header>
          <dl className="java-facts java-lab-metrics">{LAB_METRICS.filter(metric => lab[metric.key] != null).map(metric => {
            const value = Number(lab[metric.key]); const flag = labFlag(value, metric);
            return <div key={metric.key} data-flag={flag || undefined}><dt>{metric.label}</dt>
              <dd>{value} <span className="java-lab-unit">{metric.unit}</span>{flag && <span className="java-lab-flag">{flag}</span>}</dd>
              <small>Tham chiếu {metric.low != null ? metric.low + "–" + metric.high : "< " + metric.high}</small></div>;
          })}</dl>
          {lab.other_tests && <p>{lab.other_tests}</p>}{lab.notes && <p>{lab.notes}</p>}
        </section>)} />
        {canSaveResults && <div className="java-lab-editor" ref={labEditor}>{!labFormOpen && !labTarget
          ? <button type="button" className="btn secondary" onClick={() => setLabFormOpen(true)}>Ghi kết quả xét nghiệm</button>
          : <ClinicalForm submit="Lưu kết quả xét nghiệm" clear save={async form => {
          const payload = Object.fromEntries([...form.entries()].filter(([, value]) => String(value).trim())
            .map(([key, value]) => [key, ["wbc", "crp", "ige", "request_id"].includes(key) ? Number(value) : value]));
          await send(path + "/labs", "POST", { ...payload, visit_id: latest?.id ?? null });
          setLabTarget("");
          setLabFormOpen(false);
          data.reload();
          requests.reload();
        }}>
          <h3>Ghi kết quả xét nghiệm</h3>
          {!editable && <p>Bệnh án đã hoàn tất. Chọn hạng mục còn chờ để bổ sung kết quả.</p>}
          {!!pendingItems.length && <label>Liên kết với chỉ định
            <select name="request_id" required={!canOrder} value={labTarget} onChange={event => setLabTarget(event.target.value)}>
              <option value="">{canOrder ? "Ghi kết quả độc lập" : "Chọn hạng mục chờ kết quả"}</option>
              {pendingItems.map(item => <option key={item.id} value={item.id}>Phiếu #{item.request} · {item.test_name}</option>)}
            </select>
          </label>}
          <div className="java-lab-inputs">{LAB_METRICS.map(metric => <label key={metric.key}>{metric.label}
            <span className="java-unit-input"><input name={metric.key} type="number" min="0" step="0.0001" inputMode="decimal" />
              <span aria-hidden="true">{metric.unit}</span></span></label>)}</div>
          <label>Xét nghiệm khác<textarea name="other_tests" maxLength={5000} rows={2} /></label>
          <label>Ghi chú<textarea name="notes" maxLength={5000} rows={2} /></label>
          <button type="button" className="java-inline-link" onClick={() => { setLabFormOpen(false); setLabTarget(""); }}>Đóng biểu mẫu</button>
        </ClinicalForm>}</div>}
      </>}
    </>}
  </div>;
}

function VisitNotes({ visit }: { visit: Pick<Visit, "summary" | "diagnosis" | "instructions" | "follow_up_date"> }) {
  const fields = [
    ["Nội dung khám lâm sàng", visit.summary],
    ["Chẩn đoán", visit.diagnosis], ["Dặn dò", visit.instructions],
    ["Hẹn tái khám", visit.follow_up_date ? date(visit.follow_up_date) : null],
  ];
  return fields.some(([, value]) => value)
    ? <dl className="java-clinical-notes java-visit-notes">{fields.map(([label, value]) => value &&
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    : <p className="java-empty">Chưa có nội dung khám được ghi.</p>;
}

function ExamForm({ value, onChange, latest, followUp, template, onOpenAnswers, onCancelFollowUp, onVisitList, onTab, save }: {
  value: Notes; onChange: (key: keyof Notes, value: string) => void; latest?: Visit; followUp: boolean; template?: string;
  onOpenAnswers: () => void; onCancelFollowUp: () => void; onVisitList: () => void;
  onTab: (tab: ClinicalSection, visitId?: Key) => void;
  save: (form: FormData, completing: boolean) => Promise<void>;
}) {
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (followUp) formRef.current?.querySelector("textarea")?.focus();
  }, [followUp]);
  const field = (key: keyof Notes) => ({ name: key, value: value[key] ?? "",
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(key, event.currentTarget.value) });
  return <div ref={formRef}>
    <header className="java-answers-header"><div>
      <h3>{followUp ? "Ghi phiên tái khám " + ((latest?.number ?? 0) + 1) : "Ghi nội dung phiên khám " + (latest?.number ?? 1)}</h3>
      <p>{followUp ? "Phiên mới sẽ được lưu trong bệnh án này và xuất hiện trong lịch sử khám."
        : "Ghi diễn biến, kết quả thăm khám và kế hoạch theo dõi cho phiên này."}</p>
    </div><div className="java-clinical-actions">
      {template && <button className="btn secondary" type="button" onClick={onOpenAnswers}>Mở phiếu khám theo mẫu</button>}
      {latest && <button className="btn secondary" type="button" onClick={onVisitList}>Xem lịch sử phiên</button>}
    </div></header>
    <ClinicalForm submit={followUp ? "Lưu phiên tái khám" : "Lưu phiên khám"} finish={!followUp} save={save}>
      <fieldset className="java-exam-group"><legend>Triệu chứng và thăm khám</legend>
        <label>Nội dung khám lâm sàng<textarea {...field("examination")} rows={4} maxLength={5000} required
          placeholder="Ghi nhận thăm khám và các dấu hiệu quan sát được" /></label>
      </fieldset>
      <fieldset className="java-exam-group"><legend>Chẩn đoán và theo dõi</legend>
        <label>Chẩn đoán<textarea {...field("diagnosis")} rows={2} maxLength={5000} /></label>
        <label>Dặn dò<textarea {...field("instructions")} rows={3} maxLength={5000} /></label>
        <label>Ngày hẹn tái khám<input {...field("follow_up_date")} type="date" min={latest?.visit_date} /></label>
      </fieldset>
      {followUp && <button type="button" className="java-inline-link" onClick={onCancelFollowUp}>Quay lại lịch sử phiên</button>}
    </ClinicalForm>
    {!followUp && latest?.summary && <div className="java-care-context">
      <span>Trong phiên này</span>
      <button type="button" className="java-inline-link" onClick={() => onTab("prescriptions", latest.id ?? undefined)}>Kê đơn thuốc <ArrowRight size={14}/></button>
      <button type="button" className="java-inline-link" onClick={() => onTab("labs", latest.id ?? undefined)}>Chỉ định / kết quả xét nghiệm <ArrowRight size={14}/></button>
    </div>}
  </div>;
}

function ClinicalList({ empty, entries }: { empty: string; entries: React.ReactNode[] }) {
  return entries.length ? <div className="java-clinical-list">{entries}</div> : <p className="java-empty">{empty}</p>;
}

type LabCatalogItem = { code: string; name: string; group_name?: string };
function LabRequestForm({ catalogPath, save }: {
  catalogPath: string; save: (body: { test_items: { test_code: string }[]; notes: string }) => Promise<void>;
}) {
  const catalog = useData(() => api<LabCatalogItem[]>(catalogPath), [catalogPath]);
  if (catalog.error) return <ErrorState error={catalog.error} retry={catalog.reload} />;
  if (!catalog.data) return <Loading />;
  const groups = [...new Set(catalog.data.map(item => item.group_name ?? "Khác"))];
  return <ClinicalForm submit="Lưu phiếu chỉ định" clear save={async form => {
    const codes = form.getAll("test_code").map(String);
    if (!codes.length) throw new Error("Chọn ít nhất một hạng mục xét nghiệm.");
    await save({ notes: String(form.get("notes") ?? ""), test_items: codes.map(test_code => ({ test_code })) });
  }}>
    {groups.map(group => <fieldset key={group} className="java-answer-options"><legend>{group}</legend>
      {catalog.data!.filter(item => (item.group_name ?? "Khác") === group).map(item =>
        <label key={item.code} className="java-answer-option"><input type="checkbox" name="test_code" value={item.code} />{item.name}</label>)}
    </fieldset>)}
    <label>Ghi chú phiếu<textarea name="notes" maxLength={1000} rows={2} /></label>
  </ClinicalForm>;
}

function PrescriptionForm({ save }: {
  save: (payload: { items: { medicine: FormDataEntryValue | null; dosage: FormDataEntryValue | null;
    frequency: FormDataEntryValue | null; duration: FormDataEntryValue | null }[]; notes: FormDataEntryValue | null }) => Promise<void>;
}) {
  const nextId = useRef(1);
  const [lines, setLines] = useState<number[]>([0]);
  return <ClinicalForm submit="Lưu đơn thuốc" clear save={async form => {
    await save({ notes: form.get("notes"), items: lines.map(id => ({
      medicine: form.get("medicine-" + id), dosage: form.get("dosage-" + id), frequency: form.get("frequency-" + id), duration: form.get("duration-" + id),
    })) });
    setLines([nextId.current++]);
  }}>
    <h3>Kê đơn thuốc</h3>
    <datalist id="java-medicines">{MEDICINES.map(name => <option key={name} value={name} />)}</datalist>
    <datalist id="java-frequencies">{FREQUENCIES.map(name => <option key={name} value={name} />)}</datalist>
    <datalist id="java-durations">{DURATIONS.map(name => <option key={name} value={name} />)}</datalist>
    <div className="java-rx-lines">{lines.map((id, index) => <fieldset className="java-prescription-line" key={id}>
      <legend className="java-sr-only">Thuốc {index + 1}</legend>
      <label>Tên thuốc<input name={"medicine-" + id} list="java-medicines" placeholder="VD Fexofenadine 180mg" required maxLength={255} /></label>
      <label>Liều dùng<input name={"dosage-" + id} placeholder="VD 1 viên" required maxLength={100} /></label>
      <label>Tần suất<input name={"frequency-" + id} list="java-frequencies" placeholder="VD 1 lần/ngày" required maxLength={100} /></label>
      <label>Thời gian<input name={"duration-" + id} list="java-durations" placeholder="VD 14 ngày" required maxLength={100} /></label>
      <button type="button" className="java-rx-remove" disabled={lines.length === 1} aria-label={"Bỏ thuốc " + (index + 1)}
        title="Bỏ thuốc này" onClick={() => setLines(lines.filter(line => line !== id))}><X size={16} aria-hidden="true" /></button>
    </fieldset>)}</div>
    <div className="java-clinical-actions">
      <button className="btn secondary" type="button" disabled={lines.length === 30}
        onClick={() => setLines([...lines, nextId.current++])}><Plus size={16} aria-hidden="true" /> Thêm thuốc</button>
    </div>
    <label>Ghi chú đơn thuốc<textarea name="notes" rows={2} maxLength={5000} placeholder="VD Uống sau ăn" /></label>
  </ClinicalForm>;
}

function ClinicalForm({ children, submit, finish = false, clear = false, save }: {
  children: React.ReactNode; submit: string; finish?: boolean; clear?: boolean;
  save: (values: FormData, completing: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const completing = button?.getAttribute("value") === "complete";
    setBusy(true); setError(""); setMessage("");
    try {
      await save(new FormData(form), completing);
      if (clear) form.reset();
      setMessage("Đã lưu lúc " + new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) + ".");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu nội dung bệnh án.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="java-form java-clinical-form" onSubmit={handle}>
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <p className="java-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <div className="java-clinical-actions">
      <button className="btn primary" disabled={busy}>{busy ? "Đang lưu…" : submit}</button>
      {finish && !confirmFinish && <button className="btn secondary" type="button" disabled={busy}
        onClick={() => setConfirmFinish(true)}>Hoàn tất bệnh án</button>}
    </div>
    {confirmFinish && <div className="java-cancel-confirm" data-tone="neutral">
      <p>Thao tác này lưu nội dung phiên hiện tại và đóng bệnh án. Bác sĩ vẫn có thể bổ sung kết quả cho các chỉ định đã tạo.</p>
      <div className="java-clinical-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={() => setConfirmFinish(false)}>Tiếp tục theo dõi</button>
        <button className="btn primary" type="submit" value="complete" disabled={busy}>Xác nhận hoàn tất</button>
      </div>
    </div>}
  </form>;
}
