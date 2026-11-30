import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Plus,
  Check,
  FileText,
  Pill,
  FlaskConical,
  Activity,
  ImagePlus,
  MapPin,
  Trash2,
  LockKeyhole,
  CalendarDays,
  Phone,
  ClipboardCheck,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";
import { api, send, date, token, type Row, type Page } from "./api";
import {
  useApp,
  useData,
  Loading,
  ErrorState,
  Empty,
  PageTitle,
  Badge,
  Avatar,
  Modal,
  DataForm,
  navigate,
  type Field,
} from "./ui";
export function RecordDetail({ id }: { id: string }) {
  const { caps, user, writable, notify } = useApp();
  const [tab, setTab] = useState("overview"),
    [closing, setClosing] = useState(false);
  const d = useData(() => api("/medical_records/" + id), [id]);
  if (d.loading) return <Loading />;
  if (d.error) return <ErrorState error={d.error} retry={d.reload} />;
  const r = d.data!,
    p = r.patient || {},
    editable =
      writable &&
      r.status === "in_progress" &&
      r.assigned_doctor_id === user.id &&
      caps.includes("treat");
  const tabs = [
    ["overview", "Thông tin khám", FileText],
    ["prescriptions", "Đơn thuốc", Pill],
    ["labs", "Xét nghiệm", FlaskConical],
    ["tracking", "Theo dõi & ảnh", Activity],
    ["form", "Phiếu khám", ClipboardCheck],
  ] as const;
  return (
    <>
      <button className="back-link" onClick={() => navigate("records")}>
        <ArrowLeft size={16} /> Danh sách bệnh án
      </button>
      <PageTitle
        eyebrow={"Hồ sơ · BA-" + r.id}
        title={p.full_name || "Bệnh nhân #" + r.patient_id}
        description={`${r.record_type === "MAN" ? "Mề đay mạn" : "Mề đay cấp"} · Mã bệnh nhân BN-${r.patient_id}`}
        action={
          <div className="row-actions">
            <Badge status={r.status} />
            {r.status === "in_progress" && (
              <button
                disabled={!editable}
                className="btn primary"
                onClick={() => setClosing(true)}
              >
                <Check size={17} /> Chốt bệnh án
              </button>
            )}
          </div>
        }
      />
      <div className="record-layout">
        <aside className="patient-sidebar panel">
          <div className="patient-card">
            <Avatar name={p.full_name || "BN"} />
            <h3>{p.full_name}</h3>
            <span className="mono">BN-{r.patient_id}</span>
          </div>
          <dl className="detail-list">
            <div>
              <dt>Ngày sinh</dt>
              <dd>{date(p.birth_date)}</dd>
            </div>
            <div>
              <dt>Giới tính</dt>
              <dd>
                {p.gender === "Nu" ? "Nữ" : p.gender === "Nam" ? "Nam" : "—"}
              </dd>
            </div>
            <div>
              <dt>Số điện thoại</dt>
              <dd>{p.phone || "—"}</dd>
            </div>
            <div>
              <dt>Địa chỉ</dt>
              <dd>
                {[p.address, p.ward, p.province].filter(Boolean).join(", ") ||
                  "Chưa cập nhật"}
              </dd>
            </div>
            <div>
              <dt>Bác sĩ phụ trách</dt>
              <dd>
                {r.assigned_doctor_id === user.id
                  ? user.full_name
                  : r.assigned_doctor_id
                    ? "Bác sĩ #" + r.assigned_doctor_id
                    : "Chưa tiếp nhận"}
              </dd>
            </div>
          </dl>
          <div className="record-note">
            <LockKeyhole size={16} />
            <span>
              {r.status === "completed"
                ? "Hồ sơ đã chốt và được khóa chỉnh sửa."
                : "Chỉ người phụ trách và người có quyền mới được chỉnh sửa."}
            </span>
          </div>
        </aside>
        <section className="panel record-content">
          <div className="tabs">
            {tabs.map(([v, label, Icon]) => (
              <button
                key={v}
                className={tab === v ? "active" : ""}
                onClick={() => setTab(v)}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
          <div className="panel-body">
            {tab === "overview" && (
              <>
                <div className="section-heading">
                  <div>
                    <h2>Tổng quan lượt khám</h2>
                    <p>
                      Thông tin và chỉ dẫn được ghi nhận trong từng phiên khám.
                    </p>
                  </div>
                  <span className="type-label">
                    {r.record_type === "MAN" ? "Bệnh án mạn" : "Bệnh án cấp"}
                  </span>
                </div>
                <div className="record-facts">
                  <div>
                    <small>Trạng thái hồ sơ</small>
                    <Badge status={r.status} />
                  </div>
                  <div>
                    <small>Số phiên khám</small>
                    <strong>{r.visits?.length || 0}</strong>
                  </div>
                  <div>
                    <small>Ngày khám gần nhất</small>
                    <strong>{date(r.visits?.[0]?.visit_date)}</strong>
                  </div>
                </div>
                <h3 className="section-label">Lịch sử phiên khám</h3>
                {r.visits?.length ? (
                  <div className="visit-list">
                    {r.visits.map((v: Row) => (
                      <article key={v.id}>
                        <span className="timeline-dot">
                          <CalendarDays size={16} />
                        </span>
                        <div>
                          <div className="visit-title">
                            <h3>Phiên khám #{v.visit_number}</h3>
                            <span>{date(v.visit_date)}</span>
                          </div>
                          <p>{v.summary || "Chưa có tóm tắt phiên khám."}</p>
                          {v.instructions && (
                            <div className="instructions">
                              <strong>Chỉ dẫn của bác sĩ</strong>
                              <p>{v.instructions}</p>
                            </div>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="Chưa có phiên khám"
                  />
                )}
                <div className="hint">
                  <ClipboardCheck size={18} />
                  <span>
                    Chỉ dẫn và tóm tắt cuối cùng được lưu khi bạn chốt bệnh án.
                  </span>
                </div>
              </>
            )}
            {tab === "prescriptions" && (
              <Prescriptions record={r} editable={editable} />
            )}{" "}
            {tab === "labs" && <Labs record={r} editable={editable} />}{" "}
            {tab === "tracking" && <Tracking record={r} editable={editable} />}{" "}
            {tab === "form" && <RecordForm record={r} editable={editable} />}
          </div>
        </section>
      </div>
      {closing && (
        <Modal
          title="Hoàn tất & chốt bệnh án"
          onClose={() => setClosing(false)}
        >
          <p className="hint">
            Sau khi chốt, các thông tin điều trị và tổn thương trong bệnh án sẽ
            không thể chỉnh sửa. Hoàn thành các câu hỏi bắt buộc trong phiếu
            khám trước khi chốt.
          </p>
          <DataForm
            fields={[
              {
                name: "summary",
                label: "Tóm tắt phiên khám",
                type: "textarea",
              },
              {
                name: "instructions",
                label: "Chỉ dẫn của bác sĩ",
                type: "textarea",
                required: true,
              },
            ]}
            submit="Xác nhận chốt bệnh án"
            onCancel={() => setClosing(false)}
            onSubmit={async (v) => {
              await send("/medical_records/" + id, "PUT", v);
              notify("Đã chốt bệnh án.");
              setClosing(false);
              d.reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
function Prescriptions({
  record,
  editable,
}: {
  record: Row;
  editable: boolean;
}) {
  const d = useData(
    () => api<Page>(`/prescriptions/record/${record.id}?limit=100`),
    [record.id],
  );
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Đơn thuốc</h2>
          <p>Danh sách thuốc và hướng dẫn của bác sĩ phụ trách.</p>
        </div>
        <button
          className="btn primary small"
          disabled={!editable}
          onClick={() => setAdding(true)}
        >
          <Plus size={16} /> Kê đơn
        </button>
      </div>
      {d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : d.data?.items.length ? (
        <div className="prescription-list">
          {d.data.items.map((rx) => (
            <article className="sub-panel" key={rx.id}>
              <div className="sub-heading">
                <span>
                  <Pill size={17} /> Đơn thuốc DT-{rx.id}
                </span>
                <small>{date(rx.prescribed_date || rx.created_at)}</small>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Thuốc</th>
                      <th>Liều dùng & tần suất</th>
                      <th>Thời gian dùng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rx.medicines?.map((m: Row) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.medicine_name || m.medicine_id}</strong>
                          {m.treatment_plan && (
                            <small className="block muted">
                              {m.treatment_plan}
                            </small>
                          )}
                        </td>
                        <td>{m.dosage}</td>
                        <td>{m.duration}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rx.notes && <p className="rx-note">{rx.notes}</p>}
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="Chưa có đơn thuốc"
        />
      )}
      {adding && (
        <AddPrescription
          record={record}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            d.reload();
          }}
        />
      )}
    </>
  );
}
function AddPrescription({
  record,
  onClose,
  onSaved,
}: {
  record: Row;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useApp();
  const medicines = useData(() => api<Page>("/medicines?limit=100"), []);
  const [rows, setRows] = useState<Row[]>([
      {
        medicine_id: "",
        medicine_name: "",
        dosage: "",
        duration: "",
        treatment_plan: "",
      },
    ]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function update(i: number, k: string, v: string) {
    setRows((x) => x.map((r, j) => (i === j ? { ...r, [k]: v } : r)));
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      await send("/prescriptions", "POST", {
        medical_record_id: record.id,
        notes: form.get("notes") || undefined,
        medicines: rows.map((r) => ({
          ...r,
          medicine_id: r.medicine_id || undefined,
          medicine_name: r.medicine_id ? undefined : r.medicine_name,
          treatment_plan: r.treatment_plan || undefined,
        })),
      });
      notify("Đã lưu đơn thuốc.");
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Kê đơn thuốc" wide onClose={onClose}>
      <form onSubmit={save}>
        {medicines.error && (
          <p className="inline-error">
            {medicines.error} — có thể nhập tên thuốc bổ sung.
          </p>
        )}
        <div className="medicine-rows">
          {rows.map((r, i) => (
            <div className="medicine-row" key={i}>
              <div className="sub-heading">
                <strong>Thuốc {i + 1}</strong>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={"Bỏ thuốc " + (i + 1)}
                    onClick={() => setRows((x) => x.filter((_, j) => i !== j))}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
              <div className="form-grid">
                <label>
                  <span>Chọn từ danh mục</span>
                  <select
                    value={r.medicine_id}
                    onChange={(e) => update(i, "medicine_id", e.target.value)}
                  >
                    <option value="">Nhập tên thuốc bổ sung</option>
                    {medicines.data?.items.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!r.medicine_id && (
                  <label>
                    <span>Tên thuốc *</span>
                    <input
                      required
                      value={r.medicine_name}
                      onChange={(e) =>
                        update(i, "medicine_name", e.target.value)
                      }
                      placeholder="Tên thuốc được chỉ định"
                    />
                  </label>
                )}
                <label>
                  <span>Liều dùng & tần suất *</span>
                  <input
                    required
                    value={r.dosage}
                    onChange={(e) => update(i, "dosage", e.target.value)}
                    placeholder="Nhập theo chỉ định bác sĩ"
                  />
                </label>
                <label>
                  <span>Thời gian dùng *</span>
                  <input
                    required
                    value={r.duration}
                    onChange={(e) => update(i, "duration", e.target.value)}
                    placeholder="Thời gian điều trị"
                  />
                </label>
                <label className="full">
                  <span>Hướng dẫn thêm</span>
                  <input
                    value={r.treatment_plan}
                    onChange={(e) =>
                      update(i, "treatment_plan", e.target.value)
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn secondary"
          onClick={() =>
            setRows((x) => [
              ...x,
              {
                medicine_id: "",
                medicine_name: "",
                dosage: "",
                duration: "",
                treatment_plan: "",
              },
            ])
          }
        >
          <Plus size={16} /> Thêm thuốc
        </button>
        <label className="standalone">
          <span>Ghi chú đơn thuốc</span>
          <textarea name="notes" rows={3} />
        </label>
        {error && (
          <p role="alert" className="inline-error">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button className="btn primary" disabled={busy}>
            {busy && <LoaderCircle size={16} className="spin" />}Lưu đơn thuốc
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Labs({ record, editable }: { record: Row; editable: boolean }) {
  const { system, notify } = useApp();
  const d = useData(
    () => api<Page>("/lab-results/" + record.id + "?limit=100"),
    [record.id],
  );
  const requests = useData(
    () =>
      system.lab_requests === "true"
        ? api<Page>("/lab-requests/record/" + record.id)
        : Promise.resolve(null),
    [record.id],
  );
  const [adding, setAdding] = useState(false),
    [request, setRequest] = useState(false);
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Cận lâm sàng</h2>
          <p>Kết quả xét nghiệm được gắn với từng phiên khám.</p>
        </div>
        <div className="row-actions">
          {system.lab_requests === "true" && (
            <button
              className="btn secondary small"
              disabled={!editable}
              onClick={() => setRequest(true)}
            >
              Chỉ định
            </button>
          )}
          <button
            className="btn primary small"
            disabled={!editable}
            onClick={() => setAdding(true)}
          >
            <Plus size={16} /> Nhập kết quả
          </button>
        </div>
      </div>
      {requests.data?.items.length ? (
        <div className="lab-requests">
          {requests.data.items.map((r) => (
            <div className="sub-panel" key={r.id}>
              <strong>Phiếu chỉ định #{r.id}</strong>

              <div className="chips">
                {r.tests.map((t: Row, i: number) => (
                  <span key={i}>{t.test_name}</span>
                ))}
              </div>
              {r.notes && <p>{r.notes}</p>}
            </div>
          ))}
        </div>
      ) : null}
      {d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : d.data?.items.length ? (
        <div className="lab-results">
          {d.data.items.map((l) => (
            <div className="sub-panel" key={l.id}>
              <div className="sub-heading">
                <span>
                  <FlaskConical size={17} /> Kết quả #{l.id}
                </span>
                <small>{date(l.performed_at)}</small>
              </div>
              <div className="lab-values">
                {[
                  ["wbc", "WBC"],
                  ["crp", "CRP"],
                  ["ige", "IgE toàn phần"],
                ]
                  .filter(([k]) => l[k] !== null && l[k] !== undefined)
                  .map(([k, title]) => (
                    <div key={k}>
                      <small>{title}</small>
                      <strong>{l[k]}</strong>
                    </div>
                  ))}
              </div>
              {l.other_tests && <p>{l.other_tests}</p>}
              {l.notes && <p className="muted">{l.notes}</p>}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="Chưa có kết quả xét nghiệm"
        />
      )}
      {adding && (
        <Modal title="Nhập kết quả xét nghiệm" onClose={() => setAdding(false)}>
          <DataForm
            fields={[
              {
                name: "wbc",
                label: "WBC (giá trị trên phiếu)",
                type: "number",
                min: 0,
              },
              {
                name: "crp",
                label: "CRP (giá trị trên phiếu)",
                type: "number",
                min: 0,
              },
              {
                name: "ige",
                label: "IgE toàn phần (giá trị trên phiếu)",
                type: "number",
                min: 0,
              },
              {
                name: "other_tests",
                label: "Kết quả khác / đơn vị đo",
                type: "textarea",
              },
              { name: "notes", label: "Ghi chú", type: "textarea" },
            ]}
            onCancel={() => setAdding(false)}
            submit="Lưu kết quả"
            onSubmit={async (v) => {
              if (!Object.keys(v).length)
                throw new Error("Vui lòng nhập ít nhất một kết quả.");
              await send("/lab-results", "POST", {
                ...v,
                visit_id: record.visit_id,
                performed_at: new Date().toISOString(),
              });
              notify("Đã lưu kết quả xét nghiệm.");
              setAdding(false);
              d.reload();
            }}
          />
        </Modal>
      )}
      {request && (
        <Modal title="Tạo phiếu chỉ định" onClose={() => setRequest(false)}>
          <DataForm
            fields={[
              {
                name: "tests",
                label: "Danh sách xét nghiệm (mỗi dòng một mục)",
                type: "textarea",
                required: true,
              },
              { name: "notes", label: "Ghi chú", type: "textarea" },
            ]}
            submit="Lưu chỉ định"
            onCancel={() => setRequest(false)}
            onSubmit={async (v) => {
              await send("/lab-requests", "POST", {
                medical_record_id: record.id,
                tests: v.tests
                  .split("\n")
                  .map((x: string) => x.trim())
                  .filter(Boolean)
                  .map((test_name: string) => ({ test_name })),
                notes: v.notes,
              });
              notify("Đã lưu phiếu chỉ định tại workspace.");
              setRequest(false);
              requests.reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
function ProtectedImage({ id, name }: { id: string; name: string }) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    let active = true,
      object = "";
    const abort = new AbortController();
    fetch(`/api/v1/image-attachments/${id}/content`, {
      headers: { Authorization: "Bearer " + token() },
      signal: abort.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.blob();
      })
      .then((blob) => {
        object = URL.createObjectURL(blob);
        if (active) setUrl(object);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      abort.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [id]);
  return url ? (
    <img src={url} alt={name} loading="lazy" />
  ) : (
    <div className="image-placeholder">
      <ImagePlus size={25} />
      <small>{error ? "Không tải được ảnh" : "Đang tải ảnh…"}</small>
    </div>
  );
}
function Tracking({ record, editable }: { record: Row; editable: boolean }) {
  const { notify } = useApp();
  const d = useData(
    () =>
      Promise.all([
        api<Page>(`/uas7-scores/patient/${record.patient_id}?limit=100`),
        api<Page>(`/medical_records/${record.id}/lesion-episodes?limit=100`),
        api<Page>(`/medical_records/${record.id}/media?limit=100`),
      ]),
    [record.id],
  );
  const [adding, setAdding] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  const [scores, episodes, media] = d.data || [null, null, null];
  const latest = [...(scores?.items || [])]
    .sort((a, b) => a.score_date.localeCompare(b.score_date))
    .slice(-7);
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formElement = e.currentTarget;
    const form = new FormData(formElement),
      files = form.getAll("images") as File[];
    if (!files.length || files.length > 10) {
      setError("Chọn từ 1 đến 10 ảnh.");
      return;
    }
    if (files.some((f) => f.size > 5 * 1024 * 1024)) {
      setError("Mỗi ảnh tối đa 5 MB.");
      return;
    }
    const body = new FormData();
    files.forEach((f) => body.append("images", f));
    setUploading(true);
    setError("");
    try {
      await api("/image-attachments/upload?medical_record_id=" + record.id, {
        method: "POST",
        body,
      });
      notify("Đã tải ảnh lên hồ sơ.");
      formElement.reset();
      d.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Diễn tiến & tổn thương da</h2>
          <p>Điểm UAS và ảnh theo dõi của bệnh án.</p>
        </div>
      </div>
      {d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : (
        <>
          <section className="sub-panel">
            <div className="sub-heading">
              <span>
                <Activity size={17} /> Điểm UAS hằng ngày
              </span>
              <small>{latest.length} ngày hiển thị · thang 0–6/ngày</small>
            </div>
            {latest.length ? (
              <>
                <div className="score-chart">
                  {latest.map((s) => (
                    <div key={s.id}>
                      <span className="score-number">{s.daily_score}</span>
                      <div className="bar-track">
                        <div
                          className="score-bar"
                          style={{
                            height: `${Math.max(3, (Number(s.daily_score) / 6) * 100)}%`,
                          }}
                        />
                      </div>
                      <small>
                        {s.score_date.slice(8)}/{s.score_date.slice(5, 7)}
                      </small>
                    </div>
                  ))}
                </div>
                <div className="chart-legend">
                  <i /> Tổng điểm ngày = điểm sẩn + điểm ngứa. Dữ liệu do bệnh
                  nhân ghi nhận.
                </div>
              </>
            ) : (
              <Empty
                title="Chưa ghi nhận điểm UAS"
              />
            )}
          </section>
          <div className="section-heading spaced">
            <h3>Đợt tổn thương</h3>
            <button
              className="btn secondary small"
              disabled={!editable || record.record_type !== "MAN"}
              onClick={() => setAdding(true)}
            >
              <Plus size={15} /> Thêm đợt
            </button>
          </div>
          {episodes?.items.length ? (
            episodes.items.map((ep) => (
              <Episode
                key={ep.id}
                episode={ep}
                editable={editable}
                media={media?.items || []}
              />
            ))
          ) : (
            <Empty
              title="Chưa có đợt tổn thương"
            />
          )}
          <div className="section-heading spaced">
            <h3>Kho ảnh của bệnh án</h3>
            <small className="muted">Tối đa 10 ảnh/lần · 5 MB/ảnh</small>
          </div>
          <div className="media-grid">
            {media?.items.map((m) => (
              <figure key={m.id}>
                <ProtectedImage id={m.id} name={m.original_name} />
                <figcaption>
                  {m.original_name}
                  <small>
                    #{m.id} · {Math.ceil(Number(m.size_bytes) / 1024)} KB
                  </small>
                </figcaption>
              </figure>
            ))}
          </div>
          {!media?.items.length && (
            <p className="muted">Chưa có ảnh đính kèm.</p>
          )}
          <form onSubmit={upload} className="upload-box">
            <ImagePlus size={25} />
            <div>
              <strong>Thêm ảnh theo dõi</strong>
              <p>Chọn ảnh PNG, JPEG hoặc WebP.</p>
              <input
                aria-label="Chọn ảnh tổn thương"
                type="file"
                name="images"
                accept="image/png,image/jpeg,image/webp"
                multiple
                required
                disabled={!editable}
              />
            </div>
            <button className="btn secondary" disabled={!editable || uploading}>
              {uploading ? "Đang tải…" : "Tải ảnh lên"}
            </button>
          </form>
          {error && <p className="inline-error">{error}</p>}
        </>
      )}
      {adding && (
        <Modal title="Ghi nhận đợt tổn thương" onClose={() => setAdding(false)}>
          <DataForm
            fields={[
              { name: "name", label: "Tên đợt tổn thương", required: true },
              { name: "context", label: "Hoàn cảnh xuất hiện" },
              { name: "medications", label: "Thuốc đã dùng theo ghi nhận" },
              { name: "notes", label: "Chi tiết", type: "textarea" },
            ]}
            submit="Lưu đợt tổn thương"
            onCancel={() => setAdding(false)}
            onSubmit={async (v) => {
              await send("/lesion-episodes", "POST", {
                ...v,
                medical_record_id: record.id,
                started_at: new Date().toISOString(),
              });
              notify("Đã lưu đợt tổn thương.");
              setAdding(false);
              d.reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
function Episode({
  episode,
  editable,
  media,
}: {
  episode: Row;
  editable: boolean;
  media: Row[];
}) {
  const d = useData(
    () => api<Page>("/lesion-locations/episode/" + episode.id + "?limit=100"),
    [episode.id],
  );
  const [adding, setAdding] = useState(false);
  const { notify } = useApp();
  return (
    <div className="sub-panel episode">
      <div className="sub-heading">
        <span>
          <MapPin size={17} />
          {episode.name}
        </span>
        <small>{date(episode.started_at)}</small>
      </div>
      <p>{episode.context || episode.notes || "Chưa có mô tả bổ sung."}</p>
      {d.error && <p className="inline-error">{d.error}</p>}
      {d.data?.items.map((loc) => (
        <Location
          key={loc.id}
          location={loc}
          editable={editable}
          media={media}
        />
      ))}
      <button
        className="text-link"
        disabled={!editable}
        onClick={() => setAdding(true)}
      >
        <Plus size={14} /> Thêm vị trí
      </button>
      {adding && (
        <Modal title="Thêm vị trí tổn thương" onClose={() => setAdding(false)}>
          <DataForm
            fields={[
              {
                name: "body_part",
                label: "Vị trí trên cơ thể",
                required: true,
              },
              { name: "context", label: "Hoàn cảnh" },
            ]}
            onCancel={() => setAdding(false)}
            onSubmit={async (v) => {
              await send("/lesion-locations", "POST", {
                ...v,
                episode_id: episode.id,
              });
              notify("Đã lưu vị trí.");
              setAdding(false);
              d.reload();
            }}
          />
        </Modal>
      )}
    </div>
  );
}
function Location({
  location,
  editable,
  media,
}: {
  location: Row;
  editable: boolean;
  media: Row[];
}) {
  const d = useData(
    () => api<Page>("/lesion-photos/location/" + location.id + "?limit=100"),
    [location.id],
  );
  const [adding, setAdding] = useState(false);
  const { notify } = useApp();
  return (
    <div className="location">
      <div className="section-heading">
        <strong>{location.body_part}</strong>
        <button
          className="btn secondary small"
          disabled={!editable || !media.length}
          onClick={() => setAdding(true)}
        >
          <ImagePlus size={14} /> Gắn ảnh tiến triển
        </button>
      </div>
      <div className="milestones">
        {["start", "peak", "normal"].map((stage) => (
          <div key={stage}>
            <small>
              {stage === "start"
                ? "Khởi phát"
                : stage === "peak"
                  ? "Đỉnh điểm"
                  : "Hồi phục"}
            </small>
            {d.data?.items
              .filter((p) => p.milestone === stage)
              .map((p) => (
                <div className="milestone-photo" key={p.id}>
                  <ProtectedImage id={p.attachment_id} name={stage} />
                  <span>
                    Ngứa {p.itch_score ?? "—"} · Đau {p.pain_score ?? "—"}
                  </span>
                </div>
              ))}
            {!d.data?.items.some((p) => p.milestone === stage) && (
              <div className="milestone-empty">Chưa có ảnh</div>
            )}
          </div>
        ))}
      </div>
      {adding && (
        <Modal
          title={"Gắn ảnh · " + location.body_part}
          onClose={() => setAdding(false)}
        >
          <DataForm
            fields={[
              {
                name: "attachment_id",
                label: "Ảnh đã tải lên",
                type: "select",
                required: true,
                options: media.map((m) => ({
                  value: m.id,
                  label: "#" + m.id + " · " + m.original_name,
                })),
              },
              {
                name: "milestone",
                label: "Mốc tiến triển",
                type: "select",
                required: true,
                options: [
                  { value: "start", label: "Khởi phát" },
                  { value: "peak", label: "Đỉnh điểm" },
                  { value: "normal", label: "Hồi phục" },
                ],
              },
              {
                name: "itch_score",
                label: "Điểm ngứa (0–10)",
                type: "number",
                min: 0,
                max: 10,
              },
              {
                name: "pain_score",
                label: "Điểm đau (0–10)",
                type: "number",
                min: 0,
                max: 10,
              },
              {
                name: "burn_score",
                label: "Điểm rát (0–10)",
                type: "number",
                min: 0,
                max: 10,
              },
              {
                name: "hives_count",
                label: "Số lượng sẩn ghi nhận",
                type: "number",
                min: 0,
              },
            ]}
            onCancel={() => setAdding(false)}
            onSubmit={async (v) => {
              await send("/lesion-photos", "POST", {
                ...v,
                location_id: location.id,
                captured_at: new Date().toISOString(),
              });
              notify("Đã gắn ảnh tiến triển.");
              setAdding(false);
              d.reload();
            }}
          />
        </Modal>
      )}
    </div>
  );
}
function RecordForm({ record, editable }: { record: Row; editable: boolean }) {
  const { system, notify } = useApp();
  const available = system.dynamic_forms === "true";
  const d = useData(
    () =>
      available
        ? api(`/medical_records/${record.id}/answers`)
        : Promise.resolve(null),
    [record.id, available],
  );
  const templates = useData(
    () => (available ? api<Page>("/templates") : Promise.resolve(null)),
    [available],
  );
  const [values, setValues] = useState<Row>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (d.data)
      setValues(
        Object.fromEntries(
          (d.data.answers || []).map((a: Row) => [
            a.question_id,
            d.data?.template?.sections
              .flatMap((sec: Row) => sec.questions)
              .find((q: Row) => q.id === a.question_id)?.type_question ===
            "number"
              ? Number(a.answer_value)
              : a.answer_value,
          ]),
        ),
      );
  }, [d.data]);
  if (!available)
    return (
      <Empty
        title="Chưa có kho biểu mẫu"
      />
    );
  if (d.loading) return <Loading />;
  if (d.error) return <ErrorState error={d.error} retry={d.reload} />;
  if (!d.data?.template)
    return (
      <>
        <h2>Chọn biểu mẫu khám</h2>

        <DataForm
          disabled={!editable}
          fields={[
            {
              name: "template_id",
              label: "Biểu mẫu",
              type: "select",
              required: true,
              options: templates.data?.items
                .filter((t) => t.is_active === "true")
                .map((t) => ({ value: t.id, label: t.name })),
            },
          ]}
          submit="Gắn biểu mẫu"
          onSubmit={async (v) => {
            await send(`/medical_records/${record.id}/template`, "POST", v);
            notify("Đã gắn biểu mẫu.");
            d.reload();
          }}
        />
      </>
    );
  const t = d.data.template,
    qs: Row[] = t.sections.flatMap((s: Row) => s.questions);
  function visible(q: Row): boolean {
    if (!q.parent_question_id) return true;
    const p = qs.find((x) => x.id === q.parent_question_id);
    const v = values[q.parent_question_id];
    return (
      !!p &&
      visible(p) &&
      (Array.isArray(v)
        ? v.includes(q.show_if_answer)
        : String(v) === String(q.show_if_answer))
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await send(`/medical_records/${record.id}/answers`, "PUT", {
        answers: qs
          .filter(
            (q) =>
              visible(q) && values[q.id] !== undefined && values[q.id] !== "",
          )
          .map((q) => ({ question_id: q.id, answer_value: values[q.id] })),
      });
      notify("Đã lưu câu trả lời tại workspace.");
      d.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save}>
      <div className="section-heading">
        <div>
          <h2>{t.name}</h2>
          <p>{t.description}</p>
        </div>
        <span className="type-label">v{t.version}</span>
      </div>
      {t.sections.map((sec: Row) => (
        <section className="form-section" key={sec.id}>
          <h3>{sec.name}</h3>
          <div className="form-grid">
            {sec.questions.filter(visible).map((q: Row) => (
              <label key={q.id} className="full">
                <span>
                  {q.label}
                  {q.is_required === "true" && <b className="required"> *</b>}
                </span>
                {q.type_question === "radio" ? (
                  <select
                    value={values[q.id] ?? ""}
                    disabled={!editable}
                    required={q.is_required === "true"}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [q.id]: e.target.value }))
                    }
                  >
                    <option value="">Chọn…</option>
                    {q.options.map((o: Row) => (
                      <option key={o.id} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : q.type_question === "checkbox" ? (
                  <div className="check-options">
                    {q.options.map((o: Row) => (
                      <label key={o.id}>
                        <input
                          type="checkbox"
                          disabled={!editable}
                          checked={(values[q.id] || []).includes(o.value)}
                          onChange={(e) =>
                            setValues((v) => ({
                              ...v,
                              [q.id]: e.target.checked
                                ? [...(v[q.id] || []), o.value]
                                : (v[q.id] || []).filter(
                                    (x: string) => x !== o.value,
                                  ),
                            }))
                          }
                        />
                        {o.label}
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    type={
                      q.type_question === "number"
                        ? "number"
                        : q.type_question === "date"
                          ? "date"
                          : "text"
                    }
                    disabled={!editable}
                    required={q.is_required === "true"}
                    value={values[q.id] ?? ""}
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        [q.id]:
                          q.type_question === "number" && e.target.value !== ""
                            ? Number(e.target.value)
                            : e.target.value,
                      }))
                    }
                  />
                )}
              </label>
            ))}
          </div>
        </section>
      ))}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button className="btn primary" disabled={!editable || busy}>
          {busy ? "Đang lưu…" : "Lưu phiếu khám"}
        </button>
      </div>
    </form>
  );
}
