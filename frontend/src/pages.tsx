import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Users,
  CheckCircle2,
  Clock3,
  Stethoscope,
  ArrowUpRight,
  ClipboardList,
  Plus,
  Search,
  Trash2,
  Building2,
  ShieldCheck,
  Pencil,
  UserRound,
  CalendarDays,
} from "lucide-react";
import { api, send, query, date, type Row, type Page } from "./api";
import {
  useApp,
  useData,
  Loading,
  ErrorState,
  Empty,
  PageTitle,
  Badge,
  Avatar,
  Pager,
  SearchBox,
  Modal,
  DataForm,
  DeleteDialog,
  navigate,
  TableLink,
  type Field,
} from "./ui";
export const patientFields: Field[] = [
  { name: "full_name", label: "Họ và tên", required: true },
  {
    name: "phone",
    label: "Số điện thoại",
    required: true,
    placeholder: "0xxxxxxxxx",
  },
  {
    name: "password",
    label: "Mật khẩu ban đầu",
    type: "password",
    required: true,
    help: "Tối thiểu 6 ký tự. Cung cấp riêng cho bệnh nhân.",
  },
  { name: "birth_date", label: "Ngày sinh", type: "date" },
  {
    name: "gender",
    label: "Giới tính",
    type: "select",
    options: [
      { value: "Nam", label: "Nam" },
      { value: "Nu", label: "Nữ" },
    ],
  },
];
export function RecordTable({
  rows,
  reload,
}: {
  rows: Row[];
  reload: () => void;
}) {
  const { caps, writable, notify } = useApp();
  const [busy, setBusy] = useState("");
  async function accept(id: string) {
    setBusy(id);
    try {
      await send(`/medical_records/${id}/accept`, "POST");
      notify("Đã tiếp nhận bệnh án.");
      reload();
      navigate("records/" + id);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setBusy("");
    }
  }
  if (!rows.length)
    return (
      <Empty
        title="Hàng chờ đang trống"
      />
    );
  return (
    <div className="table-wrap record-table">
      <table aria-label="Danh sách bệnh án">
        <thead>
          <tr>
            <th>Bệnh nhân</th>
            <th>Mã bệnh án</th>
            <th>Phân loại</th>
            <th>Trạng thái</th>
            <th className="align-right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="record-person">
                <div className="person">
                  <Avatar name={r.patient_name || "BN"} small />
                  <div>
                    <strong>
                      {r.patient_name || "Bệnh nhân #" + r.patient_id}
                    </strong>
                    <small>
                      {r.patient_phone || "Mã BN · " + r.patient_id}
                    </small>
                  </div>
                </div>
              </td>
              <td className="record-id">
                <span className="mono">BA-{r.id}</span>
              </td>
              <td className="record-type">{r.record_type === "MAN" ? "Mề đay mạn" : "Mề đay cấp"}</td>
              <td className="record-status">
                <Badge status={r.status} />
              </td>
              <td className="record-action align-right">
                {r.status === "pending" &&
                caps.includes("treat") &&
                !r.assigned_doctor_id ? (
                  <button
                    className="btn small primary"
                    disabled={!writable || busy === r.id}
                    onClick={() => accept(r.id)}
                    title={!writable ? "DB đang chỉ đọc" : ""}
                  >
                    Tiếp nhận <ArrowUpRight size={14} />
                  </button>
                ) : (
                  <TableLink onClick={() => navigate("records/" + r.id)}>
                    Chi tiết
                  </TableLink>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Dashboard() {
  const { writable } = useApp();
  const data = useData(
    () => Promise.all([
      api("/dashboard"),
      api<Page>("/medical_records/all?status=pending&limit=5"),
      api<Page>("/medical_records/all?status=in_progress&limit=4"),
    ]), [],
  );
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  const [d, queue, active] = data.data || [{} as Row, null, null];
  const stats = [
    { label: "Bệnh nhân", value: d.patients, icon: Users, tone: "people", route: "patients" },
    { label: "Chờ tiếp nhận", value: d.pending, icon: Clock3, tone: "waiting", route: "records?status=pending" },
    { label: "Đang khám", value: d.in_progress, icon: Activity, tone: "ongoing", route: "records?status=in_progress" },
    { label: "Đã hoàn tất", value: d.completed, icon: CheckCircle2, tone: "complete", route: "records?status=completed" },
  ];
  const today = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).format(new Date());
  return (
    <>
      <section className="dashboard-heading" data-enter>
        <div className="dashboard-intro">
          <div className="dashboard-date"><CalendarDays size={16} /> {today}</div>
          <h1>Tổng quan phòng khám</h1>
        </div>
        <button className="btn dashboard-create" disabled={!writable} onClick={() => navigate("patients")}>
          <Plus size={18} /> Tạo bệnh án
        </button>
      </section>
      <div className="stats" aria-label="Số liệu phòng khám" aria-busy={data.loading}>
        {stats.map((stat) => (
          <a className="stat" data-tone={stat.tone} key={stat.label} href={"#/" + stat.route}>
            <div className="stat-top">
              <span className="stat-icon"><stat.icon size={19} /></span>
              <ArrowUpRight size={17} />
            </div>
            <strong>{data.loading ? "—" : (stat.value ?? "0")}</strong>
            <span className="stat-label">{stat.label}</span>
          </a>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>Hàng chờ tiếp nhận {!data.loading && <span className="count">{d.pending || 0}</span>}</h2>
            <a className="text-link" href="#/records?status=pending">Xem hàng chờ <ArrowRight size={16} /></a>
          </div>
          {data.loading ? <Loading /> : <RecordTable rows={queue?.items || []} reload={data.reload} />}
        </section>
        <div className="side-stack">
          <section className="panel">
            <div className="panel-heading"><h2>Ca đang phụ trách</h2><Activity size={18} className="teal" /></div>
            {data.loading ? <Loading /> : active?.items.length ? (
              <div className="active-list">
                {active.items.map((record) => (
                  <a key={record.id} href={"#/records/" + record.id}>
                    <Avatar name={record.patient_name || "BN"} small />
                    <span>
                      <strong>{record.patient_name || "Bệnh nhân #" + record.patient_id}</strong>
                      <small>BA-{record.id} · {record.record_type === "MAN" ? "Mề đay mạn" : "Mề đay cấp"}</small>
                    </span>
                    <ArrowUpRight size={16} />
                  </a>
                ))}
              </div>
            ) : <Empty title="Chưa có ca đang khám" />}
          </section>

        </div>
      </div>
    </>
  );
}
export function Patients({ search = "" }: { search?: string }) {
  const [term, setTerm] = useState(search),
    [page, setPage] = useState(1),
    [create, setCreate] = useState(false),
    [recordPatient, setRecordPatient] = useState<Row | null>(null),
    [history, setHistory] = useState<Row | null>(null);
  const { notify, writable } = useApp();
  const data = useData(
    () =>
      api<Page>("/doctor/patients" + query({ keyword: term, page, limit: 10 })),
    [term, page],
  );
  return (
    <>
      <PageTitle
        title="Bệnh nhân"
        action={
          <button
            className="btn primary"
            disabled={!writable}
            onClick={() => setCreate(true)}
          >
            <Plus size={17} /> Thêm bệnh nhân
          </button>
        }
      />
      <section className="panel">
        <div className="toolbar">
          <SearchBox
            value={term}
            onChange={(v) => {
              setTerm(v);
              setPage(1);
            }}
            placeholder="Tìm theo họ tên hoặc số điện thoại…"
          />
          <span className="muted">
            {data.data?.total_records || 0} bệnh nhân
          </span>
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState error={data.error} retry={data.reload} />
        ) : data.data?.items.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Bệnh nhân</th>
                    <th>Mã bệnh nhân</th>
                    <th>Ngày sinh</th>
                    <th>Giới tính</th>
                    <th>Số điện thoại</th>
                    <th className="align-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.items.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="person">
                          <Avatar small name={p.full_name} />
                          <strong>{p.full_name}</strong>
                        </div>
                      </td>
                      <td className="mono">BN-{p.id}</td>
                      <td>{date(p.birth_date)}</td>
                      <td>
                        {p.gender === "Nu"
                          ? "Nữ"
                          : p.gender === "Nam"
                            ? "Nam"
                            : "—"}
                      </td>
                      <td>{p.phone}</td>
                      <td className="align-right">
                        <div className="row-actions">
                          <button
                            className="btn small secondary"
                            onClick={() => setHistory(p)}
                          >
                            Lịch sử
                          </button>
                          <button
                            className="btn small primary"
                            disabled={!writable}
                            onClick={() => setRecordPatient(p)}
                          >
                            <Plus size={14} /> Bệnh án
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={Number(data.data.total_records)}
              onChange={setPage}
            />
          </>
        ) : (
          <Empty
            title="Không tìm thấy bệnh nhân"
          />
        )}
      </section>
      {create && (
        <Modal title="Thêm bệnh nhân" onClose={() => setCreate(false)}>
          <DataForm
            fields={patientFields}
            onCancel={() => setCreate(false)}
            submit="Tạo bệnh nhân"
            onSubmit={async (v) => {
              await send("/doctor/patients", "POST", v);
              notify("Đã tạo bệnh nhân.");
              setCreate(false);
              data.reload();
            }}
          />
        </Modal>
      )}
      {recordPatient && (
        <Modal
          title={"Tạo bệnh án · " + recordPatient.full_name}
          onClose={() => setRecordPatient(null)}
        >
          <DataForm
            fields={[
              {
                name: "record_type",
                label: "Loại bệnh án",
                type: "select",
                required: true,
                defaultValue: "MAN",
                options: [
                  { value: "MAN", label: "Mề đay mạn" },
                  { value: "CAP", label: "Mề đay cấp" },
                ],
              },
            ]}
            submit="Tạo bệnh án"
            onCancel={() => setRecordPatient(null)}
            onSubmit={async (v) => {
              await send("/medical_records", "POST", {
                ...v,
                patient_id: recordPatient.id,
              });
              notify("Đã tạo bệnh án trong hàng chờ.");
              setRecordPatient(null);
              navigate("records?status=pending");
            }}
          />
        </Modal>
      )}
      {history && (
        <History patient={history} onClose={() => setHistory(null)} />
      )}
    </>
  );
}
function History({ patient, onClose }: { patient: Row; onClose: () => void }) {
  const d = useData(
    () =>
      api<Page>(`/medical_records/patients/${patient.id}/history?limit=100`),
    [patient.id],
  );
  return (
    <Modal title={"Lịch sử · " + patient.full_name} wide onClose={onClose}>
      {d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : (
        <RecordTable rows={d.data?.items || []} reload={d.reload} />
      )}
    </Modal>
  );
}
export function Records({ status = "" }: { status?: string }) {
  const [filter, setFilter] = useState(status),
    [page, setPage] = useState(1);
  const data = useData(
    () =>
      api<Page>(
        "/medical_records/all" + query({ status: filter, page, limit: 10 }),
      ),
    [filter, page],
  );
  const tabs = [
    ["", "Tất cả"],
    ["pending", "Chờ tiếp nhận"],
    ["in_progress", "Đang khám"],
    ["completed", "Đã hoàn tất"],
  ];
  return (
    <>
      <PageTitle
        title="Bệnh án"
        action={
          <button className="btn primary" onClick={() => navigate("patients")}>
            <Plus size={17} /> Tạo bệnh án
          </button>
        }
      />
      <section className="panel">
        <div className="tabs">
          {tabs.map(([v, t]) => (
            <button
              key={v}
              className={filter === v ? "active" : ""}
              onClick={() => {
                setFilter(v);
                setPage(1);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {data.loading ? (
          <Loading />
        ) : data.error ? (
          <ErrorState error={data.error} retry={data.reload} />
        ) : (
          <>
            <RecordTable rows={data.data?.items || []} reload={data.reload} />
            <Pager
              page={page}
              total={Number(data.data?.total_records || 0)}
              onChange={setPage}
            />
          </>
        )}
      </section>
    </>
  );
}
const configs: Record<
  string,
  {
    title: string;
    description: string;
    icon: any;
    endpoint: string;
    fields: Field[];
    columns: [string, string][];
  }
> = {
  branches: {
    title: "Chi nhánh",
    description: "Quản lý các cơ sở trong hệ thống.",
    icon: Building2,
    endpoint: "/branches",
    fields: [
      { name: "name", label: "Tên chi nhánh", required: true },
      { name: "address", label: "Địa chỉ", required: true },
      { name: "phone", label: "Số điện thoại" },
      {
        name: "is_active",
        label: "Đang hoạt động",
        type: "checkbox",
        defaultValue: true,
      },
    ],
    columns: [
      ["name", "Tên chi nhánh"],
      ["address", "Địa chỉ"],
      ["phone", "Điện thoại"],
    ],
  },
  departments: {
    title: "Khoa / phòng ban",
    description: "Cấu trúc chuyên môn của từng chi nhánh.",
    icon: Building2,
    endpoint: "/departments",
    fields: [
      { name: "name", label: "Tên khoa", required: true },
      { name: "branch_id", label: "Chi nhánh", type: "select", required: true },
      { name: "department_type", label: "Loại khoa", required: true },
      { name: "description", label: "Mô tả", type: "textarea" },
    ],
    columns: [
      ["name", "Tên khoa"],
      ["department_type", "Loại khoa"],
      ["branch_id", "Mã chi nhánh"],
      ["description", "Mô tả"],
    ],
  },
  rooms: {
    title: "Phòng khám",
    description: "Danh sách phòng khám theo chi nhánh.",
    icon: Building2,
    endpoint: "/rooms",
    fields: [
      { name: "name", label: "Tên phòng", required: true },
      { name: "branch_id", label: "Chi nhánh", type: "select", required: true },
    ],
    columns: [
      ["name", "Tên phòng"],
      ["branch_id", "Mã chi nhánh"],
    ],
  },
  roles: {
    title: "Vai trò",
    description: "Danh mục vai trò hiện có và quyền được gán.",
    icon: ShieldCheck,
    endpoint: "/roles",
    fields: [
      { name: "name", label: "Mã vai trò", required: true },
      { name: "display_name", label: "Tên hiển thị", required: true },
      { name: "description", label: "Mô tả", type: "textarea" },
    ],
    columns: [
      ["display_name", "Vai trò"],
      ["name", "Mã vai trò"],
      ["description", "Mô tả"],
    ],
  },
  permissions: {
    title: "Quyền hạn",
    description: "Quản lý danh mục quyền nghiệp vụ.",
    icon: ShieldCheck,
    endpoint: "/permissions",
    fields: [
      { name: "name", label: "Tên quyền", required: true },
      { name: "group", label: "Nhóm quyền" },
      { name: "description", label: "Mô tả", type: "textarea" },
    ],
    columns: [
      ["name", "Tên quyền"],
      ["group", "Nhóm"],
      ["description", "Mô tả"],
    ],
  },
};
export function Catalog({ resource }: { resource: string }) {
  const c = configs[resource];
  const { notify, writable } = useApp();
  const [editing, setEditing] = useState<Row | null>(null),
    [deleting, setDeleting] = useState<Row | null>(null),
    [grant, setGrant] = useState<Row | null>(null),
    [term, setTerm] = useState(""),
    [page, setPage] = useState(1);
  const d = useData(
    () => api<Page>(c.endpoint + query({ keyword: term, page, limit: 10 })),
    [resource, term, page],
  );
  const options = useData(
    async () =>
      resource === "departments"
        ? (await api<Page>("/branches?limit=100")).items
        : resource === "rooms"
          ? (await api<Page>("/branches?limit=100")).items
          : [],
    [resource],
  );
  const fields = c.fields.map((f) =>
    f.type === "select"
      ? {
          ...f,
          options: (options.data || []).map((x) => ({
            value: x.id,
            label: x.name,
          })),
        }
      : f,
  );
  return (
    <>
      <PageTitle
        title={c.title}
        action={
          <button
            disabled={!writable}
            className="btn primary"
            onClick={() => setEditing({})}
          >
            <Plus size={17} /> Thêm mới
          </button>
        }
      />
      <section className="panel">
        <div className="toolbar">
          <SearchBox
            value={term}
            onChange={(v) => {
              setTerm(v);
              setPage(1);
            }}
          />
          <span className="muted">{d.data?.total_records || 0} mục</span>
        </div>
        {d.loading ? (
          <Loading />
        ) : d.error ? (
          <ErrorState error={d.error} retry={d.reload} />
        ) : d.data?.items.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã</th>
                    {c.columns.map(([k, v]) => (
                      <th key={k}>{v}</th>
                    ))}
                    <th className="align-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {d.data.items.map((row) => (
                    <tr key={row.id}>
                      <td className="mono">#{row.id}</td>
                      {c.columns.map(([k]) => (
                        <td key={k}>{row[k] || "—"}</td>
                      ))}
                      <td className="align-right">
                        <div className="row-actions">
                          {resource === "roles" && (
                            <button
                              className="btn small secondary"
                              onClick={() => setGrant(row)}
                            >
                              Quyền
                            </button>
                          )}
                          <button
                            className="icon-btn"
                            disabled={!writable}
                            aria-label={"Sửa " + (row.name || row.id)}
                            onClick={() => setEditing(row)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="icon-btn danger"
                            disabled={!writable}
                            aria-label={"Xóa " + (row.name || row.id)}
                            onClick={() => setDeleting(row)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={Number(d.data.total_records)}
              onChange={setPage}
            />
          </>
        ) : (
          <Empty />
        )}
      </section>
      {editing && (
        <Modal
          title={
            (editing.id ? "Chỉnh sửa · " : "Thêm · ") + c.title.toLowerCase()
          }
          onClose={() => setEditing(null)}
        >
          <DataForm
            fields={fields}
            initial={editing}
            onCancel={() => setEditing(null)}
            onSubmit={async (v) => {
              await send(
                c.endpoint + (editing.id ? "/" + editing.id : ""),
                editing.id ? "PUT" : "POST",
                v,
              );
              notify("Đã lưu " + c.title.toLowerCase() + ".");
              setEditing(null);
              d.reload();
            }}
          />
        </Modal>
      )}
      {deleting && (
        <DeleteDialog
          endpoint={c.endpoint + "/" + deleting.id}
          label={deleting.display_name || deleting.name}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            d.reload();
          }}
        />
      )}
      {grant && <Grants role={grant} onClose={() => setGrant(null)} />}
    </>
  );
}
function Grants({ role, onClose }: { role: Row; onClose: () => void }) {
  const { notify, writable } = useApp();
  const d = useData(
    () =>
      Promise.all([
        api<Page>("/permissions?limit=100"),
        api<Row[]>("/role_permissions/" + role.id),
      ]),
    [role.id],
  );
  const [busy, setBusy] = useState("");
  async function toggle(id: string, checked: boolean) {
    setBusy(id);
    try {
      await send("/role_permissions/" + role.id, checked ? "DELETE" : "POST", {
        permission_ids: [id],
      });
      notify("Đã cập nhật quyền trong danh mục vai trò.");
      d.reload();
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setBusy("");
    }
  }
  return (
    <Modal
      title={"Quyền · " + (role.display_name || role.name)}
      onClose={onClose}
    >
      <p className="hint">
        Quyền danh mục và capability truy cập API hiện được cấu hình riêng. Thay
        đổi ở đây không tự thay chính sách endpoint.
      </p>
      {d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : (
        <div className="permission-list">
          {d.data?.[0].items.map((p) => {
            const checked = !!d.data?.[1].some((x) => x.id === p.id);
            return (
              <label key={p.id}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!writable || busy === p.id}
                  onChange={() => toggle(p.id, checked)}
                />
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.description || p.group || "Quyền nghiệp vụ"}</small>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
export function UsersPage() {
  const { notify, writable, user } = useApp();
  const [page, setPage] = useState(1),
    [term, setTerm] = useState(""),
    [editing, setEditing] = useState<Row | null>(null),
    [create, setCreate] = useState(false),
    [kind, setKind] = useState("staff");
  const d = useData(
    () => api<Page>("/admin/users" + query({ page, limit: 10, keyword: term })),
    [page, term],
  );
  const refs = useData(
    () =>
      Promise.all([
        api<Page>("/roles?limit=100"),
        api<Page>("/branches?limit=100"),
      ]),
    [],
  );
  return (
    <>
      <PageTitle
        title="Tài khoản"
        action={
          <button
            disabled={!writable}
            className="btn primary"
            onClick={() => setCreate(true)}
          >
            <Plus size={17} /> Tạo tài khoản
          </button>
        }
      />
      <section className="panel">
        <div className="toolbar">
          <SearchBox
            value={term}
            onChange={(v) => {
              setTerm(v);
              setPage(1);
            }}
            placeholder="Tìm tài khoản theo tên, số điện thoại…"
          />
        </div>
        {d.loading ? (
          <Loading />
        ) : d.error ? (
          <ErrorState error={d.error} retry={d.reload} />
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Số điện thoại</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    <th className="align-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {d.data?.items.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="person">
                          <Avatar name={u.full_name} small />
                          <strong>{u.full_name}</strong>
                        </div>
                      </td>
                      <td>{u.phone}</td>
                      <td>
                        {refs.data?.[0].items.find((r) => r.id === u.role_id)
                          ?.display_name || u.role_name}
                      </td>
                      <td>
                        <span
                          className={
                            "badge " +
                            (u.is_active === "true" ? "completed" : "cancelled")
                          }
                        >
                          {u.is_active === "true" ? "Hoạt động" : "Đã khóa"}
                        </span>
                      </td>
                      <td className="align-right">
                        <button
                          className="icon-btn"
                          disabled={!writable}
                          aria-label={"Sửa tài khoản " + u.full_name}
                          onClick={() => setEditing(u)}
                        >
                          <Pencil size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={Number(d.data?.total_records || 0)}
              onChange={setPage}
            />
          </>
        )}
      </section>
      {create && (
        <Modal title="Tạo tài khoản" onClose={() => setCreate(false)}>
          <div className="segmented">
            <button
              className={kind === "staff" ? "active" : ""}
              onClick={() => setKind("staff")}
            >
              Nhân viên y tế
            </button>
            <button
              className={kind === "patient" ? "active" : ""}
              onClick={() => setKind("patient")}
            >
              Bệnh nhân
            </button>
          </div>
          <DataForm
            key={kind}
            fields={[
              ...patientFields,
              ...(kind === "staff"
                ? ([
                    {
                      name: "role_id",
                      label: "Vai trò",
                      type: "select",
                      required: true,
                      options: refs.data?.[0].items
                        .filter((x) => x.name !== "benh_nhan")
                        .map((x) => ({ value: x.id, label: x.display_name })),
                    },
                    {
                      name: "branch_id",
                      label: "Chi nhánh",
                      type: "select",
                      required: true,
                      options: refs.data?.[1].items.map((x) => ({
                        value: x.id,
                        label: x.name,
                      })),
                    },
                  ] as Field[])
                : []),
            ]}
            submit="Tạo tài khoản"
            onCancel={() => setCreate(false)}
            onSubmit={async (v) => {
              await send("/admin/users", "POST", { ...v, kind });
              notify("Đã tạo tài khoản.");
              setCreate(false);
              d.reload();
            }}
          />
        </Modal>
      )}
      {editing && (
        <Modal
          title={"Chỉnh sửa · " + editing.full_name}
          onClose={() => setEditing(null)}
        >
          <DataForm
            initial={editing}
            fields={[
              { name: "full_name", label: "Họ và tên", required: true },
              ...(editing.kind === "staff"
                ? ([
                    {
                      name: "branch_id",
                      label: "Chi nhánh công tác",
                      type: "select",
                      options: refs.data?.[1].items.map((x) => ({
                        value: x.id,
                        label: x.name,
                      })),
                    },
                  ] as Field[])
                : []),
              ...(editing.id !== user.id
                ? [
                    {
                      name: "is_active",
                      label: "Đang hoạt động",
                      type: "checkbox",
                    },
                  ]
                : []),
            ]}
            onCancel={() => setEditing(null)}
            onSubmit={async (v) => {
              const { branch_id, ...profile } = v;
              await send("/admin/users/" + editing.id, "PUT", profile);
              if (branch_id && branch_id !== editing.branch_id)
                await send("/admin/users/" + editing.id + "/assign", "PUT", {
                  branch_id,
                });
              notify("Đã cập nhật tài khoản.");
              setEditing(null);
              d.reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
export function Profile() {
  const { notify, refreshSession } = useApp();
  const d = useData(() => api("/profile"), []);
  const [tab, setTab] = useState("profile");
  return (
    <>
      <PageTitle
        title="Hồ sơ cá nhân"
      />
      <section className="panel profile-panel">
        <div className="tabs">
          <button
            className={tab === "profile" ? "active" : ""}
            onClick={() => setTab("profile")}
          >
            Thông tin cá nhân
          </button>
          <button
            className={tab === "password" ? "active" : ""}
            onClick={() => setTab("password")}
          >
            Đổi mật khẩu
          </button>
        </div>
        {d.loading ? (
          <Loading />
        ) : d.error ? (
          <ErrorState error={d.error} retry={d.reload} />
        ) : (
          <div className="panel-body">
            {tab === "profile" ? (
              <>
                <div className="profile-summary">
                  <Avatar name={d.data?.full_name || "User"} />
                  <div>
                    <h2>{d.data?.full_name}</h2>
                    <p>
                      {d.data?.phone} · {d.data?.role_name}
                    </p>
                  </div>
                </div>
                <DataForm
                  fields={[
                    { name: "full_name", label: "Họ và tên", required: true },
                    { name: "birth_date", label: "Ngày sinh", type: "date" },
                    {
                      name: "gender",
                      label: "Giới tính",
                      type: "select",
                      options: [
                        { value: "Nam", label: "Nam" },
                        { value: "Nu", label: "Nữ" },
                      ],
                    },
                    { name: "province", label: "Tỉnh / thành phố" },
                    { name: "ward", label: "Xã / phường" },
                    { name: "address", label: "Địa chỉ" },
                  ]}
                  initial={d.data || {}}
                  onSubmit={async (v) => {
                    await send("/profile", "PUT", v);
                    await refreshSession();
                    notify("Đã cập nhật hồ sơ.");
                    d.reload();
                  }}
                />
              </>
            ) : (
              <DataForm
                fields={[
                  {
                    name: "oldPassword",
                    label: "Mật khẩu hiện tại",
                    type: "password",
                    required: true,
                  },
                  {
                    name: "newPassword",
                    label: "Mật khẩu mới",
                    type: "password",
                    required: true,
                  },
                  {
                    name: "confirm_password",
                    label: "Xác nhận mật khẩu mới",
                    type: "password",
                    required: true,
                  },
                ]}
                submit="Đổi mật khẩu"
                onSubmit={async (v) => {
                  if (v.newPassword !== v.confirm_password)
                    throw new Error("Mật khẩu xác nhận chưa khớp.");
                  await send("/auth/change-password", "PUT", v);
                  sessionStorage.removeItem("drmayday.token");
                  window.dispatchEvent(new Event("session-expired"));
                  notify("Đã đổi mật khẩu. Vui lòng đăng nhập lại.");
                }}
              />
            )}
          </div>
        )}
      </section>
    </>
  );
}
