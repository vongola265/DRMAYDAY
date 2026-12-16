import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, ClipboardList, Plus, Search, SlidersHorizontal } from "lucide-react";
import { api, date, query, send } from "./api";
import { ScreeningForm, type ScreeningResult } from "./javaRecordForms";
import { enabled, TemplatePreview, type TemplateDetail } from "./javaTemplates";
import { JavaClinical } from "./javaClinical";
import { items, useAction, type Key, type Listing, type Person } from "./javaCommon";
import { type ClinicalSection } from "./javaModuleRoutes";
import { JavaPagination } from "./javaPatients";
import { ErrorState, Loading, useData } from "./ui";

type RecordRow = {
  medical_record_id: Key; patient_id: Key; patient_name: string; record_type: string;
  clinical_access?: boolean; status: string; created_at: string; assigned_doctor_id?: Key; assigned_doctor_name?: string;
  accepted_at?: string; completed_at?: string; follow_up_date?: string;
  template_id?: string; instructions?: string; chief_complaint?: string; examination?: string; diagnosis?: string;
};
const statuses: Record<string, string> = {
  pending: "Chờ tiếp nhận", in_progress: "Đang khám", completed: "Đã hoàn tất",
  cancelled: "Đã hủy", draft: "Bản nháp",
};
const same = (left?: Key, right?: Key) => String(left) === String(right);
export function RecordWorkspace({ person, selectedId, section, visitId, onSelect, onClearSelection, onPatient, onFindPatient, onScores }: {
  person: Person; selectedId?: Key; section: ClinicalSection; visitId?: Key;
  onSelect: (id: Key, section?: ClinicalSection, visitId?: Key) => void;
  onClearSelection: () => void; onPatient?: (id: Key) => void; onFindPatient?: () => void; onScores?: (id: Key) => void;
}) {
  const patient = person.kind === "patient";
  const nurse = ["dieu_duong", "nurse"].includes(person.role_name);
  const statusOptions = Object.entries(statuses).filter(([status]) => !nurse || status === "pending");
  const typeOptions = [["CAP", "Mề đay cấp"], ["MAN", "Mề đay mạn"]];
  const pageSize = 12;
  const [filter, setFilter] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string[]>([]);
  const [draftTypes, setDraftTypes] = useState<string[]>([]);
  const filterCount = filter.length + types.length;
  const toggle = (choices: string[], value: string) => choices.includes(value) ? choices.filter(item => item !== value) : [...choices, value];
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [creation, setCreation] = useState(false);
  const detailPosition = useRef<HTMLDivElement>(null);
  function showRecord(id: Key) {
    onSelect(id);
    if (window.matchMedia("(max-width: 780px)").matches) {
      requestAnimationFrame(() => detailPosition.current?.scrollIntoView({ block: "start" }));
    }
  }
  function resetSelection() {
    setPage(1); onClearSelection();
  }
  const listing = useData(() => api<Listing<RecordRow>>(patient ? "/medical_records/patients/" + person.id
    : "/medical_records/all" + query({ status: filter.join(","), page, limit: pageSize, record_type: types.join(","), keyword })),
    [person.id, patient ? null : filter, patient ? null : page, patient ? null : types, patient ? null : keyword]);
  const all = items(listing.data).filter(row => !patient || (
    (!filter.length || filter.includes(row.status)) && (!types.length || types.includes(row.record_type))
    && (!keyword || String(row.medical_record_id) === keyword.toLowerCase().replace(/^ba-/, ""))
  ));
  const rows = patient ? all.slice((page - 1) * pageSize, page * pageSize) : all;
  const total = Array.isArray(listing.data) ? all.length : Number(listing.data?.total ?? 0);
  const selected = selectedId ?? rows[0]?.medical_record_id;
  return <section className="java-page">
    <div className="java-heading">
      <h1>{patient ? "Bệnh án của tôi" : "Bệnh án"}</h1>
      {patient && <button className="btn primary" onClick={() => setCreation(value => !value)} aria-expanded={creation}>
        <Plus size={18} /> Tạo bệnh án
      </button>}
      {onFindPatient && <button className="btn primary" onClick={onFindPatient}><Search size={17} aria-hidden="true" /> Tìm bệnh nhân để tạo bệnh án</button>}
    </div>
    {creation && <CreateRecord onCancel={() => setCreation(false)} onSaved={id => {
      onSelect(id, "answers"); setPage(1); setFilter([]); setTypes([]); setSearch(""); setKeyword(""); setCreation(false); listing.reload();
    }} />}
    <section className="java-card java-record-controls" aria-label="Lọc danh sách bệnh án">
      <form className="java-record-search" onSubmit={event => {
        event.preventDefault();
        setKeyword(search.trim()); resetSelection();
      }}>
        <label className="java-directory-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" maxLength={100} aria-label="Tìm bệnh án" value={search} onChange={event => setSearch(event.target.value)}
            placeholder={patient ? "Mã bệnh án, ví dụ BA-30" : "Tên bệnh nhân hoặc mã bệnh án"} />
        </label>
        <button className="btn primary">Tìm</button>
        <button type="button" className="btn secondary" aria-expanded={filterOpen} aria-controls="record-filter-panel"
          onClick={() => {
            if (!filterOpen) { setDraftStatus(filter); setDraftTypes(types); }
            setFilterOpen(!filterOpen);
          }}><SlidersHorizontal size={17} aria-hidden="true" /> Bộ lọc{filterCount ? " (" + filterCount + ")" : ""}</button>
        {(filterCount > 0 || keyword) && <button className="btn secondary" type="button" onClick={() => {
          setFilter([]); setTypes([]); setDraftStatus([]); setDraftTypes([]); setSearch(""); setKeyword(""); resetSelection();
        }}>Xóa bộ lọc</button>}
      </form>
      {filterOpen && <section id="record-filter-panel" className="java-expanded-filter-panel" aria-label="Bộ lọc bệnh án">
        <div className="java-record-filter-groups">
          <div className="java-record-filters" role="group" aria-label="Trạng thái bệnh án">
            <strong>Trạng thái</strong>
            {statusOptions.map(([value, label]) => <button key={value} type="button" aria-pressed={draftStatus.includes(value)}
              onClick={() => setDraftStatus(toggle(draftStatus, value))}>{label}</button>)}
          </div>
          <div className="java-record-filters" role="group" aria-label="Loại bệnh án">
            <strong>Loại bệnh án</strong>
            {typeOptions.map(([value, label]) => <button key={value} type="button" aria-pressed={draftTypes.includes(value)}
              onClick={() => setDraftTypes(toggle(draftTypes, value))}>{label}</button>)}
          </div>
        </div>
        <div className="java-filter-actions">
          <button className="btn primary" type="button" onClick={() => {
            setFilter(draftStatus); setTypes(draftTypes); setFilterOpen(false); resetSelection();
          }}>Áp dụng bộ lọc</button>
          <button className="btn secondary" type="button" onClick={() => setFilterOpen(false)}>Đóng</button>
        </div>
      </section>}
      {(filterCount > 0 || listing.data && !listing.loading) && <div className="java-record-toolbar">
        {filterCount > 0 && <span>{[...statusOptions.filter(([id]) => filter.includes(id)),
          ...typeOptions.filter(([id]) => types.includes(id))].map(([, label]) => label).join(" · ")}</span>}
        {listing.data && !listing.loading && <span aria-live="polite">{total} bệnh án</span>}
      </div>}
    </section>
    {listing.error ? <ErrorState error={listing.error} retry={listing.reload} /> : listing.loading && !listing.data ? <Loading />
      : <div className="java-record-grid">
        <div className="java-record-index">
          <div className="java-record-index-title"><h2>Danh sách bệnh án</h2><span>Trang {page}</span></div>
          <div className="java-record-list" aria-label="Danh sách bệnh án">
            {rows.length === 0 && <p className="java-empty">{filter.length || types.length || keyword ? "Không có bệnh án khớp bộ lọc." : "Chưa có bệnh án."}</p>}
            {rows.map(record => <button key={record.medical_record_id} onClick={() => showRecord(record.medical_record_id)}
              aria-pressed={same(selected, record.medical_record_id)}>
              <span><strong>{patient ? recordTitle(record.record_type) : record.patient_name}</strong>
                <small>{patient ? date(record.created_at) : recordTitle(record.record_type)} · BA-{record.medical_record_id}</small></span>
              <span className="java-status" data-status={record.status}>{statuses[record.status] ?? record.status}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>)}
          </div>
          {(page > 1 || total > pageSize) && <JavaPagination page={page} next={page * pageSize < total}
            busy={listing.loading} onPage={next => { setPage(next); onClearSelection(); }} />}
        </div>
        {selected !== undefined && <div className="java-record-position" ref={detailPosition}>
          <RecordPane key={selected} id={selected} person={person} section={section} visitId={visitId}
            onSection={(next, visit) => onSelect(selected, next, visit)} onChange={listing.reload} onPatient={onPatient} onScores={onScores} />
        </div>}
      </div>}
  </section>;
}

function recordTitle(type?: string) {
  return type === "CAP" ? "Mề đay cấp" : type === "MAN" ? "Mề đay mạn" : "Hồ sơ khám";
}

export function PatientRecordAction({ patient, onSaved }: {
  patient: { id: Key; full_name: string }; onSaved: (id: Key) => void;
}) {
  const [creating, setCreating] = useState(false);
  return <div className="java-patient-record-action">
    {creating ? <CreateRecord patientId={patient.id} patientName={patient.full_name}
      onSaved={onSaved} onCancel={() => setCreating(false)} />
      : <button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> Tạo bệnh án</button>}
  </div>;
}

function CreateRecord({ patientId, patientName, onSaved, onCancel }: {
  patientId?: Key; patientName?: string; onSaved: (id: Key) => void; onCancel?: () => void;
}) {
  const data = useData(() => api<Listing<TemplateDetail>>("/templates/all?limit=100"), []);
  const templates = items(data.data).filter(t => (t.is_active == null || enabled(t.is_active)) &&
    t.sections?.some(section => section.questions?.length))
    .sort((a, b) => (b.version ?? "0").localeCompare(a.version ?? "0", undefined, { numeric: true }));
  const [selected, setSelected] = useState("");
  const template = templates.find(item => item.code_template === selected);
  const action = useAction();
  const [screening, setScreening] = useState(false);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void action.run(async () => {
      const complaint = String(values.get("chief_complaint") ?? "").trim();
      if (!complaint) throw new Error("Nhập mô tả triệu chứng hoặc lý do khám.");
      if (!template) throw new Error("Chọn mẫu bệnh án.");
      const payload = { template_id: template.code_template, chief_complaint: complaint,
        ...(patientId !== undefined ? { patient_id: Number(patientId) } : {}) };
      const created = await send<RecordRow>("/medical_records", "POST", {
        ...payload, ...(result ? { classify_id: Number(result.classify_id) } : {}),
      });
      onSaved(created.medical_record_id);
    });
  }
  return <section className="java-card java-editor java-record-creation">
    <header><h2>Tạo bệnh án</h2>
      {patientName && <p className="java-record-context">{patientName} · BN-{patientId}</p>}</header>
    <button type="button" className="btn secondary" aria-expanded={screening} onClick={() => setScreening(!screening)}>
      {screening ? "Đóng bộ câu hỏi sàng lọc" : "Mở bộ câu hỏi sàng lọc"}
    </button>
    {screening && <ScreeningForm patientId={patientId} onResult={value => {
      setResult(value); setScreening(false);
      const suitable = templates.filter(item => item.record_type === value.classified_type);
      setSelected((suitable.find(item => item.code_template === value.recommended_template_code) ?? suitable[0])?.code_template ?? "");
    }} />}
    {result && <p role="status">Kết quả sàng lọc · {recordTitle(result.classified_type)}. {result.classification_note}</p>}
    <form className="java-form" onSubmit={create}>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading ? <Loading /> : <>
      <label>Mô tả triệu chứng / lý do khám<textarea name="chief_complaint" rows={4} maxLength={2000} required
        placeholder="Ghi triệu chứng, thời điểm bắt đầu và lý do đến khám" /></label>
      <label>Mẫu bệnh án<select name="template" value={selected} onChange={event => setSelected(event.target.value)} required><option value="" disabled>Chọn mẫu bệnh án</option>
        {templates.map(t => <option key={t.code_template} value={t.code_template}>{t.name}</option>)}</select></label>
      {!templates.length && <p className="java-empty">Chưa có mẫu đang hoạt động và có câu hỏi.</p>}
      {template && <details className="java-template-group" key={template.code_template}>
        <summary><strong>Xem trước phiếu khám</strong><span>{recordTitle(template.record_type)}</span></summary>
        <TemplatePreview detail={template} />
      </details>}
      {action.error && <p role="alert" className="java-error">{action.error}</p>}
    </>}
      <div className="java-clinical-actions">
        {onCancel && <button type="button" className="btn secondary" disabled={action.busy} onClick={onCancel}>Hủy</button>}
        {!data.error && !data.loading && <button className="btn primary" disabled={action.busy || !templates.length}>{action.busy ? "Đang lưu…" : "Lưu và mở phiếu khám"}</button>}
      </div>
  </form></section>;
}

function RecordPane({ id, person, section, visitId, onSection, onChange, onPatient, onScores }: {
  id: Key; person: Person; section: ClinicalSection; visitId?: Key;
  onSection: (section: ClinicalSection, visitId?: Key) => void;
  onChange: () => void; onPatient?: (id: Key) => void; onScores?: (id: Key) => void;
}) {
  const detail = useData(() => api<RecordRow>("/medical_records/" + id), [id]);
  const action = useAction();
  const [cancelOpen, setCancelOpen] = useState(false);
  const record = detail.data;
  if (detail.error) return <ErrorState error={detail.error} retry={detail.reload} />;
  if (!record) return <Loading />;
  const doctor = ["bac_si", "doctor"].includes(person.role_name);
  const patient = person.kind === "patient";
  const admin = ["admin", "director"].includes(person.role_name);
  const closed = ["completed", "done", "cancelled"].includes(record.status);
  const assigned = doctor && same(record.assigned_doctor_id, person.id);
  const canCancel = !closed && (admin || assigned || patient && ["pending", "draft"].includes(record.status));
  async function update(path: string, method: string, body?: unknown) {
    await send(path, method, body);
    detail.reload();
    onChange();
  }
  return <article className="java-card java-detail">
    <header className="java-record-summary">
      <div className="java-record-title">
        <span className="java-file-icon"><ClipboardList size={24} aria-hidden="true" /></span>
        <div><div className="java-record-number">BA-{record.medical_record_id}</div><h2>{recordTitle(record.record_type)}</h2></div>
        <span className="java-status" data-status={record.status}>{statuses[record.status] ?? record.status}</span>
      </div>
      <dl className="java-facts">
        <div><dt>Bệnh nhân · BN-{record.patient_id}</dt><dd>{onPatient ? <button className="java-patient-link" onClick={() => onPatient(record.patient_id)}>
          {record.patient_name} <ArrowRight size={14} aria-hidden="true" />
        </button> : record.patient_name}</dd></div>
        <div><dt>Bác sĩ phụ trách</dt><dd>{record.assigned_doctor_name
          ? <>{record.assigned_doctor_name}<small>Mã {record.assigned_doctor_id}</small></>
          : "Chưa tiếp nhận"}</dd></div>
        <div><dt>Ngày mở hồ sơ</dt><dd>{date(record.created_at)}</dd></div>
        <div><dt>Ngày hẹn tái khám</dt><dd>{record.follow_up_date ? date(record.follow_up_date) : "Chưa đặt lịch"}</dd></div>
        {record.accepted_at && <div><dt>Ngày tiếp nhận</dt><dd>{date(record.accepted_at)}</dd></div>}
        {record.completed_at && <div><dt>Ngày hoàn tất</dt><dd>{date(record.completed_at)}</dd></div>}
      </dl>
      <div className="java-flow-actions">
        {doctor && record.status === "pending" && !record.assigned_doctor_id && <button className="btn primary" disabled={action.busy}
          onClick={() => void action.run(async () => {
            await update("/medical_records/" + id + "/accept", "POST", {});
            onSection("exam");
          })}>Tiếp nhận và mở màn khám</button>}
        {record.record_type === "MAN" && onScores && (patient || assigned) && <button type="button" className="btn secondary"
          onClick={() => onScores(record.patient_id)}>Nhật ký UAS7</button>}
        {canCancel && !cancelOpen && <button className="btn secondary java-cancel-record" disabled={action.busy}
          onClick={() => setCancelOpen(true)}>Hủy bệnh án</button>}
      </div>
      {cancelOpen && canCancel && <section className="java-cancel-confirm" aria-label="Xác nhận hủy bệnh án">
        <p>Bệnh án BA-{id} sẽ chuyển sang trạng thái Đã hủy. Nội dung đã lưu vẫn có thể xem lại theo quyền truy cập.</p>
        <div className="java-flow-actions">
          <button className="btn secondary" disabled={action.busy} onClick={() => setCancelOpen(false)}>Giữ bệnh án</button>
          <button className="btn primary java-cancel-record" disabled={action.busy}
            onClick={() => void action.run(async () => {
              await update("/medical_records/" + id + "/status", "PATCH", { status: "cancelled" });
              setCancelOpen(false);
            })}>Xác nhận hủy bệnh án</button>
        </div>
      </section>}
      {action.error && <p role="alert" className="java-error">{action.error}</p>}
    </header>
    {record.chief_complaint?.includes("Hồ sơ thực hành ") && <p className="java-practice-notice">Hồ sơ thực hành · Dữ liệu tổng hợp</p>}
    {record.clinical_access === false ? <p className="java-empty">
      {doctor && record.status === "pending" && !record.assigned_doctor_id
        ? "Tiếp nhận bệnh án để xem phiếu của bệnh nhân và ghi nội dung phiên khám."
        : "Nội dung bệnh án chỉ hiển thị cho bệnh nhân và bác sĩ phụ trách."}
    </p> : <JavaClinical key={record.medical_record_id} record={record} tab={section} onTab={onSection}
      person={person} recordType={record.record_type} status={record.status} template={record.template_id} visitId={visitId} assignedDoctor={assigned}
      editable={doctor && record.status === "in_progress" && same(record.assigned_doctor_id, person.id)}
      onSaved={detail.reload} onComplete={onChange} />}
  </article>;
}
