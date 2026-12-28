import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, ClipboardList, Plus, Search, SlidersHorizontal } from "lucide-react";
import { api, date, query, send } from "./api";
import { ScreeningForm, type ScreeningResult } from "./javaRecordForms";
import { TemplatePreview, type TemplateDetail } from "./javaTemplates";
import { JavaClinical } from "./javaClinical";
import { items, recordTitle, useAction, type Key, type Listing, type Person } from "./javaCommon";
import { type ClinicalSection } from "./javaModuleRoutes";
import { JavaPagination } from "./javaPatients";
import { ErrorState, Loading, useData } from "./ui";

type RecordRow = {
  medical_record_id: Key; patient_id: Key; patient_name: string; record_type: string;
  clinical_access?: boolean; status: string; created_at: string; assigned_doctor_id?: Key; assigned_doctor_name?: string;
  accepted_at?: string; completed_at?: string; follow_up_date?: string;
  template_id?: string; instructions?: string; examination?: string; diagnosis?: string;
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
  const queueStatuses = nurse ? ["pending"] : ["pending", "in_progress"];
  const counts = useData(async () => patient ? {} : Object.fromEntries(await Promise.all(queueStatuses.map(async status =>
    [status, Number((await api<Listing<RecordRow>>("/medical_records/all" + query({ status, page: 1, limit: 1 })) as { total?: number }).total ?? 0)]))) as Record<string, number>,
    [patient, listing.data]);
  const queue = filter.length === 1 ? filter[0] : filter.length ? "custom" : "";
  const chipOnly = !patient && queueStatuses.includes(queue) && !types.length;
  function showQueue(status: string) {
    setFilter(status ? [status] : []); setDraftStatus(status ? [status] : []); resetSelection();
  }
  const position = rows.findIndex(row => same(row.medical_record_id, selected));
  const previous = position > 0 ? rows[position - 1].medical_record_id : undefined;
  const next = position >= 0 && position < rows.length - 1 ? rows[position + 1].medical_record_id : undefined;
  const hasNextPage = page * pageSize < total;
  const [landing, setLanding] = useState<{ where: "first" | "last"; from: unknown } | null>(null);
  const step = useRef<(direction: -1 | 1) => void>(() => undefined);
  step.current = direction => {
    const target = direction < 0 ? previous : next;
    if (target !== undefined) onSelect(target);
    else if (direction > 0 && hasNextPage) { setLanding({ where: "first", from: listing.data }); setPage(page + 1); }
    else if (direction < 0 && page > 1) { setLanding({ where: "last", from: listing.data }); setPage(page - 1); }
  };
  useEffect(() => {
    if (!landing || listing.loading || listing.data === landing.from || !rows.length) return;
    onSelect((landing.where === "first" ? rows[0] : rows[rows.length - 1]).medical_record_id);
    setLanding(null);
  }, [landing, listing.loading, listing.data, rows, onSelect]);
  useEffect(() => {
    if (patient) return;
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "j" || event.key === "J") { event.preventDefault(); step.current(1); }
      if (event.key === "k" || event.key === "K") { event.preventDefault(); step.current(-1); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [patient]);
  return <section className="java-page">
    <div className="java-heading">
      <h1>{patient ? "Bệnh án của tôi" : "Bệnh án"}</h1>
      {patient && <button className="btn primary" onClick={() => setCreation(value => !value)} aria-expanded={creation}>
        <Plus size={18} /> Tạo bệnh án
      </button>}
      {onFindPatient && <button className="btn primary" onClick={onFindPatient}><Search size={17} aria-hidden="true" /> Tìm bệnh nhân để tạo bệnh án</button>}
    </div>
    {creation && <CreateRecord onCancel={() => setCreation(false)} onSaved={id => {
      onSelect(id); setPage(1); setFilter([]); setTypes([]); setSearch(""); setKeyword(""); setCreation(false); listing.reload();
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
        {(filterCount > 0 && !chipOnly || keyword) && <button className="btn secondary" type="button" onClick={() => {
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
      {filterCount > 0 && !chipOnly && <div className="java-record-toolbar">
        <span>Đang lọc: {[...statusOptions.filter(([id]) => filter.includes(id)),
          ...typeOptions.filter(([id]) => types.includes(id))].map(([, label]) => label).join(" · ")}</span>
      </div>}
    </section>
    {listing.error ? <ErrorState error={listing.error} retry={listing.reload} /> : listing.loading && !listing.data ? <Loading />
      : <div className="java-record-grid">
        <div className="java-record-index">
          <div className="java-record-index-title"><h2>Danh sách bệnh án</h2>
            <span aria-live="polite">{listing.data && !listing.loading ? total + " bệnh án" : ""}{page > 1 ? " · Trang " + page : ""}</span></div>
          {!patient && <div className="java-queue" role="group" aria-label="Hàng chờ">
            {([["", "Tất cả"], ...queueStatuses.map(status => [status, statuses[status]])] as [string, string][]).map(([status, label]) =>
              <button key={status || "all"} type="button" aria-pressed={queue === status} onClick={() => showQueue(status)}>
                {label}{status && counts.data && <span className="java-queue-count">{counts.data[status] ?? 0}</span>}
              </button>)}
          </div>}
          <div className="java-record-list" aria-label="Danh sách bệnh án">
            {rows.length === 0 && <p className="java-empty">{filter.length || types.length || keyword ? "Không có bệnh án khớp bộ lọc." : "Chưa có bệnh án."}</p>}
            {rows.map(record => <button key={record.medical_record_id} onClick={() => showRecord(record.medical_record_id)}
              aria-pressed={same(selected, record.medical_record_id)}>
              <span><strong>{patient ? recordTitle(record.record_type) : record.patient_name}</strong>
                <small>{patient ? (record.created_at ? date(record.created_at) : "Mới tạo") : recordTitle(record.record_type)} · BA-{record.medical_record_id}</small></span>
              <span className="java-status" data-status={record.status}>{statuses[record.status] ?? record.status}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>)}
          </div>
          {(page > 1 || total > pageSize) && <JavaPagination page={page} totalPages={Math.max(1, Math.ceil(total / pageSize))} next={page * pageSize < total}
            busy={listing.loading} onPage={next => { setPage(next); onClearSelection(); }} />}
        </div>
        {selected !== undefined && <div className="java-record-position" ref={detailPosition}>
          <RecordPane key={selected} id={selected} person={person} section={section} visitId={visitId}
            onStep={patient || total < 2 ? undefined : { previous: previous !== undefined || page > 1 ? () => step.current(-1) : undefined,
              next: next !== undefined || hasNextPage ? () => step.current(1) : undefined,
              label: position >= 0 ? ((page - 1) * pageSize + position + 1) + "/" + total : "" }}
            onSection={(next, visit) => onSelect(selected, next, visit)} onChange={listing.reload} onPatient={onPatient} onScores={onScores} />
        </div>}
      </div>}
  </section>;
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
  const data = useData(() => api<Listing<TemplateDetail>>("/templates/all?type=BENH_AN&limit=100"), []);
  const templates = items(data.data).filter(t => t.template_type !== "PHAN_LOAI" && t.status === "DANG_DUNG");
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState("");
  const template = templates.find(item => item.code_template === selected);
  const action = useAction();
  const [screening, setScreening] = useState(false);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (!kind) throw new Error("Chọn loại bệnh án.");
      if (kind === "TUY_CHINH" && !template) throw new Error("Chọn mẫu bệnh án.");
      const created = await send<RecordRow>("/medical_records", "POST", {
        ...(kind === "TUY_CHINH" ? { template_id: template!.code_template } : { record_type: kind }),
        ...(patientId !== undefined ? { patient_id: Number(patientId) } : {}),
        ...(result ? { classify_id: Number(result.classify_id) } : {}),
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
      setResult(value); setScreening(false); setKind(value.classified_type);
    }} />}
    {result && <p role="status">Kết quả sàng lọc · {recordTitle(result.classified_type)}. {result.classification_note}</p>}
    <form className="java-form" onSubmit={create}>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading ? <Loading /> : <>
      <label>Loại bệnh án<select value={kind} onChange={event => setKind(event.target.value)} required>
        <option value="" disabled>Chọn loại bệnh án</option>
        <option value="CAP">Mề đay cấp</option><option value="MAN">Mề đay mạn</option>
        {!!templates.length && <option value="TUY_CHINH">Theo mẫu bệnh án</option>}</select></label>
      {kind === "TUY_CHINH" && <label>Mẫu bệnh án<select value={selected} onChange={event => setSelected(event.target.value)} required>
        <option value="" disabled>Chọn mẫu bệnh án</option>
        {templates.map(t => <option key={t.code_template} value={t.code_template}>{t.name} · v{t.version}</option>)}</select></label>}
      {template && <details className="java-template-group" key={template.code_template}>
        <summary><strong>Xem trước phiếu khám</strong><span>{template.author_name}</span></summary>
        <TemplatePreview detail={template} />
      </details>}
      {action.error && <p role="alert" className="java-error">{action.error}</p>}
    </>}
      <div className="java-clinical-actions">
        {onCancel && <button type="button" className="btn secondary" disabled={action.busy} onClick={onCancel}>Hủy</button>}
        {!data.error && !data.loading && <button className="btn primary" disabled={action.busy}>{action.busy ? "Đang lưu…" : "Tạo bệnh án"}</button>}
      </div>
  </form></section>;
}

function RecordPane({ id, person, section, visitId, onStep, onSection, onChange, onPatient, onScores }: {
  id: Key; person: Person; section: ClinicalSection; visitId?: Key;
  onStep?: { previous?: () => void; next?: () => void; label: string };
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
  const admin = person.role_name === "admin";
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
        {patient || !record.patient_name
          ? <div><div className="java-record-number">BA-{record.medical_record_id}</div><h2>{recordTitle(record.record_type)}</h2></div>
          : <div><div className="java-record-number">{recordTitle(record.record_type)} · BA-{record.medical_record_id}</div><h2>{record.patient_name}</h2></div>}
        <span className="java-status" data-status={record.status}>{statuses[record.status] ?? record.status}</span>
        {onStep && <div className="java-record-step" role="group" aria-label="Chuyển bệnh án">
          <button type="button" className="btn secondary" disabled={!onStep.previous} onClick={onStep.previous}
            aria-label="Bệnh án trước" title="Bệnh án trước (phím K)"><ChevronLeft size={17} aria-hidden="true" /></button>
          {onStep.label && <span>{onStep.label}</span>}
          <button type="button" className="btn secondary" disabled={!onStep.next} onClick={onStep.next}
            aria-label="Bệnh án sau" title="Bệnh án sau (phím J)"><ChevronRight size={17} aria-hidden="true" /></button>
        </div>}
      </div>
      <dl className="java-facts">
        {patient ? null : <div><dt>Bệnh nhân · BN-{record.patient_id}</dt><dd>{onPatient ? <button className="java-patient-link" onClick={() => onPatient(record.patient_id)}>
          Hồ sơ bệnh nhân <ArrowRight size={14} aria-hidden="true" />
        </button> : record.patient_name}</dd></div>}
        <div><dt>Bác sĩ phụ trách</dt><dd>{record.assigned_doctor_name
          ? record.assigned_doctor_name
          : "Chưa tiếp nhận"}</dd></div>
        {record.created_at && <div><dt>Ngày mở hồ sơ</dt><dd>{date(record.created_at)}</dd></div>}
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
        {canCancel && !cancelOpen && <button type="button" className="java-inline-link java-danger-link" disabled={action.busy}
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
