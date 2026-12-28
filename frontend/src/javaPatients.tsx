import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, ContactRound, MapPin, Plus, Search, SlidersHorizontal, ShieldCheck, UserRound, UsersRound, X } from "lucide-react";
import { api, date, query, send } from "./api";
import { items, recordTitle, type Listing } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

type PatientId = number | string;
type PatientSummary = { id: PatientId; full_name: string; phone: string; gender?: string; birth_year?: number; province?: string };
type PatientProfile = PatientSummary & {
  date_of_birth?: string;
  gender?: string;
  city_address?: string;
  commune_address?: string;
  hamlet_address?: string;
  ma_his?: string;
  career?: string;
  ethnic?: string;
  health_insurance_number?: string;
  health_insurance_validate?: string;
  next_of_kin_name?: string;
  next_of_kin_phone?: string;
};
type Visit = {
  visit_id: PatientId | null;
  medical_record_id: PatientId;
  visit_number: number;
  visit_date: string;
  record_type: string;
  doctor_id: PatientId;
  doctor_name: string;
  summary?: string;
  instructions?: string;
  diagnosis?: string;
  follow_up_date?: string;
};
type ActiveRecord = { medical_record_id: PatientId; status: "pending" | "in_progress"; record_type: string; follow_up_date?: string };
type StaffProfile = Pick<PatientProfile, "full_name" | "phone" | "date_of_birth" |
  "gender" | "city_address" | "commune_address" | "hamlet_address"> & {
  username?: string; work_place?: string; is_active?: boolean;
};

const careers: Record<string, string> = {
  "Cong nhan": "Công nhân",
  "Nong dan": "Nông dân",
  "Hoc sinh - Sinh vien": "Học sinh / Sinh viên",
  "Can bo cong chuc": "Cán bộ / Công chức",
  Khac: "Khác",
};
const genders: Record<string, string> = {
  Nam: "Nam", Nu: "Nữ", Kh: "Khác", male: "Nam", female: "Nữ", other: "Khác",
};

const patientGenderOptions = [
  ["female", "Nữ"], ["male", "Nam"], ["other", "Khác"], ["unknown", "Chưa ghi"],
] as const;
type PatientGender = (typeof patientGenderOptions)[number][0];
type PatientFilters = { keyword: string; genders: PatientGender[]; from: string; to: string; provinces: string[] };
const emptyPatientFilters: PatientFilters = { keyword: "", genders: [], from: "", to: "", provinces: [] };

export function JavaPatientDirectory({ onSelect }: { onSelect: (id: PatientId) => void }) {
  const [draft, setDraft] = useState(emptyPatientFilters);
  const [filters, setFilters] = useState(emptyPatientFilters);
  const [filterError, setFilterError] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [provinceSearch, setProvinceSearch] = useState("");
  const options = useData(() => filterOpen ? api<{ provinces: string[] }>("/workspace/patients/filter-options") : Promise.resolve(null), [filterOpen]);
  const count = filters.genders.length + filters.provinces.length + Number(!!(filters.from || filters.to));
  const filtered = !!(filters.keyword || count);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const patients = useData(() => {
    const values = new URLSearchParams(query({ keyword: filters.keyword, gender: filters.genders.join(","),
      birth_year_from: filters.from, birth_year_to: filters.to, page, limit: 15 }));
    filters.provinces.forEach(province => values.append("province", province));
    return api<{ items: PatientSummary[]; has_next: boolean; total_pages: number; total_records: number }>("/workspace/patients/page?" + values);
  }, [filters, page]);
  const rows = patients.data?.items ?? [];
  const currentYear = new Date().getFullYear();

  function apply(next: PatientFilters) {
    setFilterError("");
    setDraft(next);
    setFilters(next);
    setPage(1);
  }

  function toggleGender(value: PatientGender) {
    setDraft(previous => ({ ...previous, genders: previous.genders.includes(value)
      ? previous.genders.filter(option => option !== value) : [...previous.genders, value] }));
  }

  const applied = [
    ...(filters.keyword ? [{ key: "keyword", label: "Tìm: " + filters.keyword, next: { ...filters, keyword: "" } }] : []),
    ...patientGenderOptions.filter(([value]) => filters.genders.includes(value)).map(([value, label]) =>
      ({ key: value, label, next: { ...filters, genders: filters.genders.filter(gender => gender !== value) } })),
    ...filters.provinces.map(province => ({ key: "province-" + province, label: province,
      next: { ...filters, provinces: filters.provinces.filter(item => item !== province) } })),
    ...(filters.from || filters.to ? [{ key: "birth", label: filters.from && filters.to
      ? `Năm sinh ${filters.from}–${filters.to}` : filters.from ? "Năm sinh từ " + filters.from : "Năm sinh đến " + filters.to,
      next: { ...filters, from: "", to: "" } }] : []),
  ];

  return <section className="java-page">
    <div className="java-heading">
      <h1>{creating ? "Tạo bệnh nhân" : "Bệnh nhân"}</h1>
      {!creating && <button className="btn primary" onClick={() => setCreating(true)}>
        <Plus size={18} aria-hidden="true" /> Tạo bệnh nhân
      </button>}
    </div>
    {creating ? <CreatePatient onCancel={() => setCreating(false)} onSaved={id => {
      setCreating(false);
      patients.reload();
      onSelect(id);
    }} /> : <>
      <form className="java-card java-patient-search" onSubmit={event => {
        event.preventDefault();
        if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "apply") {
          apply({ ...filters, keyword: draft.keyword.trim() });
          return;
        }
        if (draft.from && draft.to && Number(draft.from) > Number(draft.to)) {
          setFilterError("Năm sinh bắt đầu cần nhỏ hơn hoặc bằng năm kết thúc.");
          return;
        }
        apply({ ...draft, keyword: draft.keyword.trim() });
        setFilterOpen(false);
      }}>
        <div className="java-expanded-filter-toolbar">
          <label className="java-filter-keyword">
          <span>Tìm bệnh nhân</span>
          <span className="java-directory-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={draft.keyword} onChange={event => setDraft({ ...draft, keyword: event.target.value })}
              placeholder="Họ tên, số điện thoại, mã BN hoặc mã HIS" />
          </span>
          </label>
          <button type="submit" value="search" className="btn primary">Tìm</button>
          <button type="button" className="btn secondary" aria-expanded={filterOpen} aria-controls="patient-filter-panel"
            onClick={() => {
              if (!filterOpen) { setDraft({ ...filters, keyword: draft.keyword }); setProvinceSearch(""); }
              setFilterOpen(!filterOpen);
            }}><SlidersHorizontal size={17} aria-hidden="true" /> Bộ lọc{count ? " (" + count + ")" : ""}</button>
        </div>
        {filterOpen && <section id="patient-filter-panel" className="java-expanded-filter-panel" aria-label="Bộ lọc bệnh nhân">
        <div className="java-patient-filter-fields">
          <fieldset className="java-filter-gender">
            <legend>Giới tính <small>Có thể chọn nhiều</small></legend>
            <div className="java-filter-options">
              {patientGenderOptions.map(([value, label]) => <label key={value}>
                <input type="checkbox" checked={draft.genders.includes(value)} onChange={() => toggleGender(value)} />
                {label}
              </label>)}
            </div>
          </fieldset>
          <fieldset className="java-filter-years">
            <legend>Khoảng năm sinh</legend>
            <div>
              <label>Từ năm<input type="number" placeholder="1980" min={1900} max={currentYear} value={draft.from}
                onChange={event => { setDraft({ ...draft, from: event.target.value }); setFilterError(""); }} /></label>
              <label>Đến năm<input type="number" placeholder="2000" min={1900} max={currentYear} value={draft.to}
                onChange={event => { setDraft({ ...draft, to: event.target.value }); setFilterError(""); }} /></label>
            </div>
          </fieldset>
          <fieldset className="java-filter-provinces">
            <legend>Tỉnh / thành phố</legend>
            {options.error ? <ErrorState error={options.error} retry={options.reload} /> : !options.data ? <Loading /> : <>
              {options.data.provinces.length > 6 && <input type="search" value={provinceSearch}
                aria-label="Tìm tỉnh hoặc thành phố" placeholder="Tìm tỉnh / thành phố"
                onChange={event => setProvinceSearch(event.target.value)} />}
              <div className="java-filter-options">
                {options.data.provinces.filter(value => draft.provinces.includes(value) ||
                  value.toLocaleLowerCase("vi").includes(provinceSearch.trim().toLocaleLowerCase("vi"))).map(value =>
                  <label key={value}><input type="checkbox" checked={draft.provinces.includes(value)}
                    onChange={() => setDraft(previous => ({ ...previous, provinces: previous.provinces.includes(value)
                      ? previous.provinces.filter(item => item !== value) : [...previous.provinces, value] }))} />{value}</label>)}
                {!options.data.provinces.length && <span>Chưa có tỉnh/thành trong hồ sơ.</span>}
              </div>
            </>}
          </fieldset>
        </div>
        {filterError && <p className="inline-error" role="alert">{filterError}</p>}
        <div className="java-filter-actions">
          <button className="btn primary" type="submit" value="apply">Áp dụng bộ lọc</button>
          <button className="btn secondary" type="button" onClick={() => setFilterOpen(false)}>Đóng</button>
        </div>
        </section>}
        {filtered && <ul className="java-active-filters" aria-label="Bộ lọc đang áp dụng">
          {applied.map(item => <li key={item.key}><button type="button" aria-label={"Bỏ bộ lọc " + item.label}
            onClick={() => apply(item.next)}>{item.label} <X size={14} aria-hidden="true" /></button></li>)}
          <li><button type="button" onClick={() => apply(emptyPatientFilters)}>Xóa bộ lọc</button></li>
        </ul>}
      </form>
      {patients.loading ? <Loading /> : patients.error ? <ErrorState error={patients.error} retry={patients.reload} /> :
        <div className="java-card java-directory">
          <header className="java-panel-title"><h2>Danh sách bệnh nhân</h2>
            <span aria-live="polite">{rows.length} hồ sơ trên trang {page}</span>
          </header>
          {rows.length ? <table className="java-data-table">
            <thead><tr><th scope="col">Bệnh nhân</th><th scope="col">Mã bệnh nhân</th>
              <th scope="col">Số điện thoại</th><th scope="col">Giới tính</th><th scope="col">Năm sinh</th><th scope="col"><span className="java-sr-only">Thao tác</span></th></tr></thead>
            <tbody>{rows.map(patient => <tr key={patient.id}>
              <td><span className="java-directory-person"><span className="java-mini-icon"><UserRound size={17} aria-hidden="true" /></span>
                <strong>{patient.full_name}</strong></span></td>
              <td><span className="java-code">BN-{patient.id}</span></td>
              <td>{patient.phone}</td><td>{genders[patient.gender ?? ""] ?? "—"}</td><td>{patient.birth_year ?? "—"}</td>
              <td><button className="java-patient-link" onClick={() => onSelect(patient.id)}
                aria-label={"Hồ sơ " + patient.full_name}>Xem hồ sơ <ArrowRight size={16} aria-hidden="true" /></button></td>
            </tr>)}</tbody>
          </table> : <p className="java-empty">{filtered ? "Không tìm thấy kết quả phù hợp." : "Chưa có hồ sơ bệnh nhân."}</p>}
        </div>}
      {(page > 1 || patients.data?.has_next) && <JavaPagination page={page} next={patients.data?.has_next === true}
        busy={patients.loading} totalPages={patients.data?.total_pages} onPage={setPage} />}
    </>}
  </section>;
}

export function JavaPagination({ page, next, busy, onPage, totalPages }: {
  page: number; next: boolean; busy: boolean; onPage: (page: number) => void; totalPages?: number;
}) {
  const [draft, setDraft] = useState(String(page));
  useEffect(() => setDraft(String(page)), [page]);
  const target = Number(draft);
  const valid = /^\d+$/.test(draft) && Number.isSafeInteger(target) && target >= 1 && (totalPages == null || target <= totalPages);
  return <nav className="java-patient-pages" aria-label="Phân trang">
    <button type="button" className="btn secondary java-page-arrow" aria-label="Trang trước" title="Trang trước"
      disabled={page === 1 || busy} onClick={() => onPage(page - 1)}><ChevronLeft size={19} aria-hidden="true" /></button>
    <form className="java-page-jump" onSubmit={event => {
      event.preventDefault();
      if (valid && !busy) onPage(target);
    }}>
      <label>Trang <input aria-label="Chọn số trang" type="number" min={1} max={totalPages} step={1}
        value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} /></label>
      {totalPages != null && <span aria-live="polite">/ {totalPages}</span>}
      <button type="submit" className="btn secondary java-page-go" disabled={busy || !valid || target === page}>Đi</button>
    </form>
    <button type="button" className="btn secondary java-page-arrow" aria-label="Trang sau" title="Trang sau"
      disabled={!next || busy} onClick={() => onPage(page + 1)}><ChevronRight size={19} aria-hidden="true" /></button>
  </nav>;
}

function CreatePatient({ onSaved, onCancel }: { onSaved: (id: PatientId) => void; onCancel: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const payload = Object.fromEntries([...fields].flatMap(([key, field]) => {
      if (typeof field !== "string") return [];
      const value = key === "password" ? field : field.trim();
      return value ? [[key, value]] : [];
    }));
    try {
      const patient = await send<PatientProfile>("/workspace/patients", "POST", payload);
      onSaved(patient.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tạo hồ sơ bệnh nhân.");
    } finally {
      setSaving(false);
    }
  }
  return <form className="java-form java-patient-form" onSubmit={create}>
    <p className="java-form-note">Các trường có dấu <strong>*</strong> là bắt buộc.</p>
    <fieldset className="java-form-section java-form-wide" disabled={saving}>
      <legend><ContactRound size={18} aria-hidden="true" /> Thông tin cơ bản</legend>
      <div className="java-field-grid">
        <label><span>Họ và tên <b className="java-required" aria-hidden="true">*</b></span>
          <input name="full_name" autoComplete="off" maxLength={100} required /></label>
        <label><span>Số điện thoại <b className="java-required" aria-hidden="true">*</b></span>
          <input name="phone" type="tel" autoComplete="off" pattern="0[35789][0-9]{8}" maxLength={10} required /></label>
        <div>
          <label><span>Mật khẩu ban đầu <b className="java-required" aria-hidden="true">*</b></span>
            <input name="password" type="password" autoComplete="new-password" minLength={6} maxLength={64}
              aria-describedby="java-initial-password-help" required /></label>
          <p id="java-initial-password-help" className="java-field-help">Mật khẩu cần ít nhất 6 ký tự.</p>
        </div>
        <label>Ngày sinh<input name="date_of_birth" type="date" max={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" })} /></label>
        <label>Giới tính<select name="gender"><option value="">Chọn giới tính</option>
          <option value="male">Nam</option><option value="female">Nữ</option><option value="other">Khác</option>
        </select></label>
        <label>Dân tộc<input name="ethnic" maxLength={50} /></label>
        <label>Nghề nghiệp<input name="career" maxLength={255} list="patient-careers" /></label>
        <datalist id="patient-careers">{Object.values(careers).map(label => <option key={label} value={label} />)}</datalist>
        <label>Mã HIS<input name="ma_his" maxLength={50} /></label>
      </div>
    </fieldset>
    <fieldset className="java-form-section" disabled={saving}>
      <legend><MapPin size={18} aria-hidden="true" /> Địa chỉ</legend>
      <div className="java-field-grid">
        <label>Tỉnh / thành phố<input name="city_address" maxLength={100} /></label>
        <label>Xã / phường<input name="commune_address" maxLength={100} /></label>
        <label className="java-form-wide">Số nhà, đường / thôn<input name="hamlet_address" maxLength={255} /></label>
      </div>
    </fieldset>
    <fieldset className="java-form-section" disabled={saving}>
      <legend><ShieldCheck size={18} aria-hidden="true" /> Bảo hiểm y tế</legend>
      <div className="java-field-grid">
        <label className="java-form-wide">Số thẻ bảo hiểm y tế<input name="health_insurance_number" maxLength={30} /></label>
        <label className="java-form-wide">Bảo hiểm có giá trị đến<input name="health_insurance_validate" type="date" /></label>
      </div>
    </fieldset>
    <fieldset className="java-form-section java-form-wide" disabled={saving}>
      <legend><UsersRound size={18} aria-hidden="true" /> Người thân</legend>
      <div className="java-field-grid">
        <label>Họ tên người thân<input name="next_of_kin_name" maxLength={250} /></label>
        <label>Số điện thoại người thân<input name="next_of_kin_phone" type="tel" pattern="[0-9]{10}" maxLength={10} /></label>
        <label className="java-form-wide">Địa chỉ người thân<input name="next_of_kin_address" maxLength={255} /></label>
      </div>
    </fieldset>
    <div className="java-form-footer java-form-wide">
      {error && <p className="java-error" role="alert">{error}</p>}
      <div className="java-form-actions">
        <button className="btn secondary" type="button" disabled={saving} onClick={onCancel}>Hủy</button>
        <button className="btn primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu hồ sơ bệnh nhân"}</button>
      </div>
    </div>
  </form>;
}

function SparseFacts({ rows }: { rows: [string, string | undefined][] }) {
  const filled = rows.filter(([, value]) => value), missing = rows.filter(([, value]) => !value).map(([label]) => label);
  return <>
    {filled.length > 0 && <dl className="java-facts">{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {missing.length > 0 && <p className="java-missing-facts"><strong>Chưa cập nhật:</strong> {missing.join(", ")}</p>}
  </>;
}

function Facts({ rows }: { rows: [string, string | undefined][] }) {
  return <dl className="java-facts">{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value || "Chưa có thông tin"}</dd></div>)}</dl>;
}

export function JavaPatientFile({ id, onBack, onRecord, onScores, recordAction, showActiveRecords }: {
  id: PatientId; onBack?: () => void; onRecord: (id: PatientId, visitId?: PatientId | null) => void;
  onScores?: () => void; recordAction?: (patient: PatientProfile) => ReactNode; showActiveRecords?: boolean;
}) {
  const data = useData(() => api<PatientProfile>("/workspace/patients/" + id), [id]);
  const visits = useData(() => api<Visit[]>("/workspace/patients/" + id + "/visits"), [id]);
  const patient = data.data;
  const lastVisit = visits.data?.[0];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="java-page java-patient-file">
    {onBack && <button className="btn secondary java-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Danh sách bệnh nhân</button>}
    <header className="java-file-summary">
      <div className="java-file-title">
        <span className="java-file-icon"><UserRound size={26} aria-hidden="true" /></span>
        <h1 tabIndex={-1} ref={heading}>{patient?.full_name ?? "Hồ sơ bệnh nhân"}</h1>
        {patient?.ma_his?.startsWith("PRACTICE-CNW-") && <span className="java-practice-mark">Hồ sơ thực hành</span>}
      </div>
      {patient && <Facts rows={[
        ["Mã bệnh nhân", "BN-" + patient.id],
        ["Số điện thoại", patient.phone],
        ["Lần khám gần nhất", lastVisit ? date(lastVisit.visit_date) :
          visits.loading ? "Đang tải…" : visits.error ? "Chưa tải được" : "Chưa có phiên khám"],
      ]} />}
    </header>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !patient ? <Loading /> : <>
      <div className="java-patient-actions">
        {recordAction?.(patient)}
        {onScores && <button className="btn secondary" onClick={onScores}><Activity size={17} aria-hidden="true" /> Xem nhật ký UAS7</button>}
      </div>
      <div className="java-patient-details">
        <div className="java-editor">
          {showActiveRecords && <ActivePatientRecords patientId={id} onRecord={onRecord} />}
          <VisitHistory visits={visits} onRecord={onRecord} />
        </div>
        <aside className="java-patient-facts" aria-label="Thông tin hồ sơ">
          <section className="java-card"><h2>Thông tin bệnh nhân</h2>
            <SparseFacts rows={[
              ["Ngày sinh", patient.date_of_birth ? date(patient.date_of_birth) : undefined],
              ["Giới tính", genders[patient.gender ?? ""]],
              ["Địa chỉ", [patient.hamlet_address, patient.commune_address, patient.city_address].filter(Boolean).join(", ")],
              ["Dân tộc", patient.ethnic],
              ["Nghề nghiệp", careers[patient.career ?? ""] ?? patient.career],
              ["Mã HIS", patient.ma_his],
              ["Số thẻ BHYT", patient.health_insurance_number],
              ["BHYT giá trị đến", patient.health_insurance_validate ? date(patient.health_insurance_validate) : undefined],
              ["Người thân", patient.next_of_kin_name],
              ["SĐT người thân", patient.next_of_kin_phone],
            ]} />
          </section>
        </aside>
      </div></>}
  </section>;
}

function ActivePatientRecords({ patientId, onRecord }: { patientId: PatientId; onRecord: (id: PatientId) => void }) {
  const data = useData(() => api<Listing<ActiveRecord>>("/medical_records/all" +
    query({ patient_id: patientId, status: "in_progress,pending", limit: 100 })), [patientId]);
  const records = items(data.data);
  return <section className="java-card java-active-visits">
    <header className="java-panel-title"><h2>Bệnh án đang mở</h2></header>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading ? <Loading /> :
      records.length ? <ul>{records.map(record => <li key={record.medical_record_id}>
        <div><strong>BA-{record.medical_record_id} · {recordTitle(record.record_type)}</strong>
          <p>{record.status === "pending" ? "Chờ tiếp nhận" : "Đang theo dõi"}
            {record.follow_up_date && " · Hẹn tái khám " + date(record.follow_up_date)}</p></div>
        <button className="btn secondary" type="button" onClick={() => onRecord(record.medical_record_id)}>
          {record.status === "pending" ? "Mở để tiếp nhận" : "Mở để tiếp tục khám"}
        </button>
      </li>)}</ul> : <p className="java-empty">Chưa có bệnh án đang mở trong danh sách của bạn.</p>}
  </section>;
}

function VisitHistory({ visits, onRecord }: { visits: ReturnType<typeof useData<Visit[]>>; onRecord: (id: PatientId, visitId?: PatientId | null) => void }) {
  return <section className="java-card java-visit-history">
    <header className="java-panel-title"><h2>Lịch sử khám</h2>
      {visits.data && <span>{visits.data.length} phiên khám</span>}
    </header>
    {visits.error ? <ErrorState error={visits.error} retry={visits.reload} /> : visits.loading ? <Loading /> :
      visits.data?.length ? <ol className="java-visits">{visits.data.map(visit =>
        <li key={visit.visit_id ?? "record-" + visit.medical_record_id}>
          <span className="java-visit-icon"><CalendarDays size={17} aria-hidden="true" /></span>
          <article className="java-visit-entry">
            <div className="java-visit-header">
              <h3><time dateTime={visit.visit_date}>{date(visit.visit_date)}</time></h3>
              <span>Phiên khám {visit.visit_number}</span>
            </div>
            <p className="java-visit-record">{recordTitle(visit.record_type)} · BA-{visit.medical_record_id}</p>
            {visit.doctor_name && <p className="java-visit-doctor">Bác sĩ {visit.doctor_name}</p>}
            {visit.summary && <p>{visit.summary}</p>}
            {visit.diagnosis && <p><strong>Chẩn đoán</strong> · {visit.diagnosis}</p>}
            {visit.instructions && <div className="java-instructions"><h4>Dặn dò</h4><p>{visit.instructions}</p></div>}
            {visit.follow_up_date && <p>Hẹn tái khám {date(visit.follow_up_date)}</p>}
            <button className="java-inline-link" onClick={() => onRecord(visit.medical_record_id, visit.visit_id)}>
              Xem phiên {visit.visit_number} · BA-{visit.medical_record_id} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </article>
        </li>)}</ol> : <p className="java-empty">Chưa có phiên khám.</p>}
  </section>;
}

export function JavaStaffProfile({ staffId, role }: { staffId: PatientId; role: string }) {
  const organizationalRole = ["Bác sĩ", "Điều dưỡng", "Quản trị viên"].includes(role);
  const offices = useData(() => organizationalRole
    ? api<{ branch?: string; department?: string; room?: string }>("/workspace/organization") : Promise.resolve(null), [organizationalRole]);
  const data = useData(() => api<StaffProfile>("/profile"), []);
  const profile = data.data;
  return <section className="java-page">
    <div className="java-heading"><h1>Thông tin cá nhân</h1></div>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !profile ? <Loading /> :
      <div className="java-profile-layout">
        <section className="java-card java-profile-identity">
          <span className="java-file-icon"><UserRound size={28} aria-hidden="true" /></span>
          <div><h2>{profile.full_name}</h2><p>{role}</p></div>
          <Facts rows={[[role === "Bác sĩ" ? "Mã bác sĩ" : "Mã nhân viên", String(staffId)],
            ["Trạng thái tài khoản", profile.is_active == null ? undefined : profile.is_active ? "Đang hoạt động" : "Đã khóa"]]} />
          {organizationalRole && <div className="java-staff-offices">
            <h3>Đơn vị được phân công</h3>
            {offices.error ? <ErrorState error={offices.error} retry={offices.reload} /> : offices.loading ? <Loading />
              : offices.data?.branch ? <Facts rows={[["Chi nhánh", offices.data.branch],
                ["Khoa / phòng ban", offices.data.department], ["Phòng khám", offices.data.room]]} />
              : <p>Chưa được phân đơn vị.</p>}
            <p>Quản trị viên cập nhật phân công chi nhánh, khoa và phòng khám.</p>
          </div>}
        </section>
        <section className="java-card java-form java-staff-profile">
          <div className="java-panel-title"><h2>Liên hệ và thông tin cá nhân</h2>
            <a className="java-inline-link" href="#profile-work-place">Sửa nơi làm việc</a>
          </div>
          <label>Số điện thoại<input type="tel" value={profile.phone ?? ""} readOnly /></label>
          <Facts rows={[
            ["Ngày sinh", profile.date_of_birth ? date(profile.date_of_birth) : undefined],
            ["Giới tính", genders[profile.gender ?? ""]],
            ["Nơi làm việc tự khai", profile.work_place || "Chưa khai báo"],
            ["Địa chỉ", [profile.hamlet_address, profile.commune_address, profile.city_address].filter(Boolean).join(", ")],
          ]} />
        </section>
      </div>}
  </section>;
}
