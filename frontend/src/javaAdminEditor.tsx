import { useState } from "react";
import { api, date, send } from "./api";
import { roles, useAction, type Key } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";
import { TemplateSections } from "./javaTemplates";

export type Catalog = "users" | "roles" | "permissions" | "branches" | "departments" | "rooms" | "templates";
export type CatalogRow = {
  id?: Key; user_id?: Key; name?: string; full_name?: string; phone?: string; role_name?: string;
  code_template?: string; display_name?: string; username?: string; description?: string; gender?: string;
  address?: string; is_active?: boolean | number | string; active?: boolean; created_at?: string;
  record_type?: string; role_id?: Key; department_id?: Key; branch_id?: Key; room_id?: Key; version?: string;
};
export const rowTitle = (row: CatalogRow) =>
  (row.full_name ?? row.display_name ?? row.name ?? row.code_template ?? "").replace(/^\s*(?:\[demo\]\s*)+/i, "") || "Chưa có tên";
export const rowKey = (row: CatalogRow, catalog: Catalog) => catalog === "templates" ? row.code_template ?? row.id : row.user_id ?? row.id;
export const isStaffRow = (row?: CatalogRow) => !!row?.role_name && !["patient", "benh_nhan"].includes(row.role_name);
export type OrganizationScope = { branch_id?: Key; department_id?: Key; room_id?: Key };
type Field = { key: keyof CatalogRow | "password" | "internal"; label: string; type?: string; required?: boolean;
  choices?: { value: string; label: string }[]; pattern?: string; max?: number; disabled?: boolean };
const nameField: Field = { key: "name", label: "Tên", required: true, max: 100 };
const description: Field = { key: "description", label: "Mô tả", type: "textarea", max: 500 };
const phone: Field = { key: "phone", label: "Số điện thoại", type: "tel", required: true };
const status: Field = { key: "is_active", label: "Trạng thái", choices: [
  { value: "1", label: "Đang hoạt động" }, { value: "0", label: "Đã tắt" },
] };
const numeric = new Set(["role_id", "branch_id", "department_id", "room_id"]);
const optionRows = (rows: CatalogRow[] | null | undefined) => (rows ?? []).filter(row => row.id != null)
  .map(row => ({ value: String(row.id), label: roles[row.name ?? ""] ?? rowTitle(row) }));
const roomsFor = (rows: CatalogRow[] | undefined, branch: string, department: string) =>
  (rows ?? []).filter(room => String(room.branch_id) === branch && String(room.department_id) === department);

export function AdminEditor({ catalog, label, row, organization, focusPermission, onSaved, onAssignmentSaved, onClose }: {
  catalog: Catalog; label: string; row?: CatalogRow; organization?: OrganizationScope; focusPermission?: number;
  onSaved: (created?: CatalogRow) => void; onAssignmentSaved: () => void; onClose: () => void;
}) {
  const id = row ? rowKey(row, catalog) : undefined;
  const base = catalog === "users" ? "/admin/users" : "/" + catalog;
  const detail = useData(() => id == null || catalog === "roles" || catalog === "permissions"
    ? Promise.resolve(row ?? null) : api<CatalogRow>(base + "/" + encodeURIComponent(id)), [catalog, id]);
  const needsRoles = catalog === "users";
  const [internal, setInternal] = useState(catalog === "users" && id == null && !!organization?.branch_id);
  const [branch, setBranch] = useState(String(organization?.branch_id ?? ""));
  const [department, setDepartment] = useState(String(organization?.department_id ?? ""));
  const [remove, setRemove] = useState(false);
  const choices = useData(async () => ({
    roles: needsRoles ? await api<CatalogRow[]>("/roles") : [],
    branches: catalog === "departments" || internal ? await api<CatalogRow[]>("/branches") : [],
    departments: catalog === "rooms" || internal ? await api<CatalogRow[]>("/departments") : [],
    rooms: internal ? await api<CatalogRow[]>("/rooms") : [],
  }), [catalog, internal]);
  const action = useAction();
  const value = detail.data ?? row;
  const roleItems = choices.data?.roles?.filter(role => !internal || !["patient", "benh_nhan", "admin"].includes(role.name ?? ""));
  const descriptors: Record<Catalog, Field[]> = {
    users: [
      { key: "full_name", label: "Họ và tên", required: true, max: 150 },
      ...(id == null ? [phone, { key: "password", label: "Mật khẩu khởi tạo", type: "password", required: true }] as Field[] : []),
      { key: "role_id", label: "Vai trò", required: true, choices: optionRows(roleItems) },
      { key: "gender", label: "Giới tính", choices: [{ value: "male", label: "Nam" }, { value: "female", label: "Nữ" }] },
      ...(internal ? [
        { key: "branch_id", label: "Chi nhánh", required: true, choices: optionRows(choices.data?.branches) },
        { key: "department_id", label: "Khoa", required: true, disabled: !branch,
          choices: optionRows(choices.data?.departments?.filter(row => String(row.branch_id) === branch)) },
        { key: "room_id", label: "Phòng khám", disabled: !department,
          choices: optionRows(roomsFor(choices.data?.rooms, branch, department)) },
      ] as Field[] : [status]),
    ],
    roles: [{ ...nameField, label: "Mã vai trò", pattern: "[A-Za-z0-9_\\-]+", max: 50 }, description],
    permissions: [{ ...nameField, label: "Mã quyền", pattern: "[a-z0-9_\\-]+" }, description],
    branches: [nameField, { key: "address", label: "Địa chỉ", required: true, max: 255 }, phone],
    departments: [nameField, { key: "branch_id", label: "Chi nhánh", required: true, choices: optionRows(choices.data?.branches) }, description],
    rooms: [nameField, { key: "department_id", label: "Khoa", required: true, choices: optionRows(choices.data?.departments) }, description],
    templates: [...(id == null ? [{ key: "code_template", label: "Mã biểu mẫu", required: true, pattern: "TMPL_[A-Z0-9_]{3,40}" }] as Field[] : []),
      nameField, { key: "record_type", label: "Loại bệnh án", required: true, choices: [
        { value: "CAP", label: "Mề đay cấp" }, { value: "MAN", label: "Mề đay mạn" },
      ] }, description, { key: "version", label: "Phiên bản", pattern: "[0-9]+(\\.[0-9]+){0,2}" }, ...(id == null ? [] : [status])],
  };
  if (detail.error) return <section className="java-editor">
    <div className="java-panel-title"><h3>Không mở được mục chỉnh sửa</h3>
      <button className="btn secondary" type="button" onClick={onClose}>Đóng</button></div>
    <ErrorState error={detail.error} retry={detail.reload} />
  </section>;
  if (detail.loading && id != null && !detail.data || choices.loading && !choices.data) return <Loading />;
  const canDelete = id != null && catalog !== "roles";
  const roleName = value?.name ?? "";
  const roleDetails = catalog === "roles" && id != null;
  const formTitle = catalog === "roles" ? "Tạo vai trò" : "Thêm " + label.toLowerCase();
  const displayTitle = id == null ? formTitle : roleDetails ? roles[roleName] ?? rowTitle(value ?? {}) : rowTitle(value ?? {});
  const fields = <form className="java-form" onSubmit={event => {
      event.preventDefault();
      const input = new FormData(event.currentTarget);
      void action.run(async () => {
        const body: Record<string, string | number> = {};
        for (const [key, raw] of input) {
          const val = key === "password" ? String(raw) : String(raw).trim();
          if (!val && !["description", "address"].includes(key)) continue;
          body[key] = numeric.has(key) || key === "is_active" && catalog === "users" ? Number(val) : val;
        }
        if (catalog === "templates" && id == null) body.is_active = "0";
        const saved = await send<CatalogRow>(internal ? "/auth/create-staff" : base + (id == null ? "" : "/" + encodeURIComponent(id)),
          id == null ? "POST" : "PUT", body);
        onSaved(catalog === "templates" && id == null ? saved : undefined);
      });
    }}>
      {catalog === "templates" && id == null && <p>Mẫu được tạo ở trạng thái chưa kích hoạt. Thêm các phần, câu hỏi rồi bật mẫu khi sẵn sàng.</p>}
      {descriptors[catalog].map(field => {
        const raw = value?.[field.key as keyof CatalogRow] ?? (id == null ? organization?.[field.key as keyof OrganizationScope] : undefined);
        const fallback = field.key === "is_active" ? "1" : field.key === "version" ? "1" : "";
        let initial = raw == null ? fallback : String(raw);
        if (field.key === "is_active" && raw != null) initial = ["true", "1"].includes(initial) ? "1" : "0";
        if (field.key === "gender" && raw != null) initial = /^(nu|nữ|female)$/i.test(initial) ? "female" : /^(nam|male)$/i.test(initial) ? "male" : "";
        if (internal && field.key === "branch_id") initial = branch;
        if (internal && field.key === "department_id") initial = department;
        if (internal && field.key === "room_id" && !field.choices?.some(item => item.value === initial)) initial = "";
        return <label key={field.key}>{field.label}
          {field.choices ? <select key={internal && field.key === "room_id" ? branch + "/" + department : field.key}
            name={field.key} required={field.required} disabled={field.disabled} defaultValue={initial}
            value={internal && field.key === "branch_id" ? branch : internal && field.key === "department_id" ? department : undefined}
            onChange={event => {
              if (internal && field.key === "branch_id") { setBranch(event.target.value); setDepartment(""); }
              if (internal && field.key === "department_id") setDepartment(event.target.value);
            }}>
            {field.key !== "is_active" && <option value="">Chọn {field.label.toLowerCase()}</option>}
            {field.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select> : field.type === "textarea" ?
            <textarea name={field.key} defaultValue={initial} maxLength={field.max} rows={3} /> :
            <input name={field.key} type={field.type ?? "text"} defaultValue={initial} required={field.required}
              pattern={field.pattern} maxLength={field.max} minLength={field.key === "password" ? 6 : undefined}
              autoComplete={field.key === "password" ? "new-password" : undefined} />}
        </label>;
      })}
      <div className="java-flow-actions">
        <button className="btn primary" disabled={action.busy || choices.loading || !!choices.error}>
          {id == null ? catalog === "templates" ? "Tạo mẫu và thêm câu hỏi" : "Tạo mới" : "Lưu thay đổi"}</button>
        {canDelete && catalog !== "users" && <button className="btn secondary" type="button" disabled={action.busy}
          onClick={() => setRemove(!remove)}>Xóa mục</button>}
      </div>
    </form>;
  return <section className="java-editor">
    <div className="java-panel-title"><h3>{displayTitle}</h3>
      <button className="btn secondary" type="button" onClick={onClose}>Đóng</button></div>
    {catalog === "users" && id == null && <label className="java-flow-actions"><input type="checkbox" checked={internal}
      onChange={event => { setInternal(event.target.checked); setBranch(String(organization?.branch_id ?? "")); setDepartment(String(organization?.department_id ?? "")); }} /> Tạo tài khoản nội bộ và phân cơ sở</label>}
    {catalog === "users" && value && id != null && <dl className="java-facts">
      <div><dt>Mã tài khoản</dt><dd>TK-{id}</dd></div>
      <div><dt>Số điện thoại</dt><dd>{value.phone || "Chưa có thông tin"}</dd></div>
      <div><dt>Ngày tạo</dt><dd>{date(value.created_at)}</dd></div>
    </dl>}
    {choices.error && <ErrorState error={choices.error} retry={choices.reload} />}
    {roleDetails && value?.description && <p className="java-admin-guide">{value.description}</p>}
    {roleDetails && <RolePermissions id={id} admin={roleName === "admin"} focusPermission={focusPermission} />}
    {id != null && catalog === "users" && value && isStaffRow(value) && <StaffAssignment key={id}
      id={id} row={value} onSaved={() => { detail.reload(); onAssignmentSaved(); }} />}
    {roleDetails ? <details className="java-editor"><summary>Chỉnh thông tin vai trò</summary>{fields}</details> :
      catalog === "templates" && id != null ? <details className="java-editor"><summary>Thông tin và trạng thái mẫu</summary>{fields}</details> : fields}

    {canDelete && catalog === "users" && !remove && <div className="java-admin-delete">
      <button type="button" className="btn secondary java-cancel-record" disabled={action.busy}
        onClick={() => setRemove(true)}>Xóa tài khoản</button>
    </div>}
    {remove && <section className="java-cancel-confirm" aria-label={catalog === "users" ? "Xác nhận xóa tài khoản" : "Xác nhận xóa mục"}>
      <p>{catalog === "users" ? <>Xóa tài khoản của <strong>{displayTitle}</strong> (TK-{id})? Người này sẽ mất quyền đăng nhập.
        Thông tin cá nhân và bệnh án liên quan được lưu lại.</> : "Xác nhận xóa mục này?"}</p>
      <div className="java-flow-actions">
        <button type="button" className="btn secondary" disabled={action.busy} onClick={() => setRemove(false)}>Hủy</button>
        <button type="button" className="btn primary java-cancel-record" disabled={action.busy}
          onClick={() => void action.run(async () => {
            await send(base + "/" + encodeURIComponent(id!), "DELETE");
            onSaved();
          })}>{catalog === "users" ? "Xác nhận xóa tài khoản" : "Xác nhận xóa"}</button>
      </div>
    </section>}
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
    {id != null && catalog === "templates" && <TemplateSections code={String(id)} />}
  </section>;
}

function StaffAssignment({ id, row, onSaved }: { id: Key; row: CatalogRow; onSaved: () => void }) {
  const [branch, setBranch] = useState(String(row.branch_id ?? ""));
  const [department, setDepartment] = useState(String(row.department_id ?? ""));
  const [room, setRoom] = useState(String(row.room_id ?? ""));
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const data = useData(async () => {
    const [branches, departments, rooms] = await Promise.all([
      api<CatalogRow[]>("/branches"), api<CatalogRow[]>("/departments"), api<CatalogRow[]>("/rooms"),
    ]);
    return { branches, departments, rooms };
  }, []);
  const roomOptions = optionRows(roomsFor(data.data?.rooms, branch, department));
  return <details className="java-staff-assignment" open>
    <summary>Phân công cơ sở</summary>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      <form className="java-form" onSubmit={event => {
        event.preventDefault(); setSaved(false);
        void action.run(async () => {
          await send("/admin/users/" + id + "/assignment", "PUT", {
            branchId: Number(branch), departmentId: Number(department), roomId: room ? Number(room) : null,
          });
          setSaved(true); onSaved();
        });
      }}>
        <label>Chi nhánh<select required value={branch} onChange={event => {
          setBranch(event.target.value); setDepartment(""); setRoom(""); setSaved(false);
        }}><option value="">Chọn chi nhánh</option>{optionRows(data.data.branches).map(option =>
          <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label>Khoa<select required disabled={!branch} value={department} onChange={event => {
          setDepartment(event.target.value); setRoom(""); setSaved(false);
        }}><option value="">Chọn khoa</option>{optionRows(data.data.departments.filter(item => String(item.branch_id) === branch)).map(option =>
          <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label>Phòng khám<select disabled={!department} value={room} onChange={event => { setRoom(event.target.value); setSaved(false); }}>
          <option value="">{department ? "Chưa phân phòng" : "Chọn khoa trước"}</option>{roomOptions.map(option =>
            <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        {department && !roomOptions.length && <p className="java-admin-guide">
          Khoa này chưa có phòng khám. Trong Quản trị → Phòng khám, mở phòng cần dùng và chọn khoa phụ trách.
        </p>}
        <div><button className="btn primary" disabled={action.busy || !branch || !department}>Lưu phân công</button></div>
        {saved && <p role="status">Đã cập nhật đơn vị công tác.</p>}
        {action.error && <p className="inline-error" role="alert">{action.error}</p>}
      </form>}
  </details>;
}

type Endpoint = { method: string; path: string };
type EndpointRule = Endpoint & { permission_id: Key };
const endpointKey = ({ method, path }: Endpoint) => method + " " + path;
const permissionTitle = (row: CatalogRow) => row.description?.trim() || rowTitle(row);
const roleTitle = (row: CatalogRow) => roles[row.name ?? ""] ?? rowTitle(row);

const endpointTitles: Record<string, string> = {
  "GET /workspace/patients/page": "Tìm và lọc bệnh nhân",
  "GET /workspace/patients/{id}": "Xem thông tin bệnh nhân",
  "POST /workspace/patients": "Tạo hồ sơ bệnh nhân",
  "GET /medical_records/all": "Xem danh sách bệnh án",
  "GET /medical_records/{id}": "Mở bệnh án",
  "POST /medical_records": "Tạo bệnh án",
  "GET /image-attachments/record/{id}": "Xem ảnh của bệnh án",
  "POST /image-attachments/upload-multiple": "Tải nhiều ảnh lên",
};
const endpointMethods: Record<string, string> = { GET: "Đọc", POST: "Gửi", PUT: "Cập nhật", PATCH: "Cập nhật", DELETE: "Xóa" };

export function EndpointPermissions({ visible, onManageRoles }: { visible: boolean; onManageRoles: (id: number, name: string) => void }) {
  const url = "/admin/endpoint-permissions";
  const [endpoint, setEndpoint] = useState("");
  const [search, setSearch] = useState("");
  const [permission, setPermission] = useState("");
  const [requiresPermission, setRequiresPermission] = useState(false);
  const [message, setMessage] = useState("");
  const action = useAction();
  const data = useData(async () => {
    const [apiRules, permissions] = await Promise.all([
      api<{ endpoints: Endpoint[]; rules: EndpointRule[] }>(url), api<CatalogRow[]>("/permissions"),
    ]);
    return { ...apiRules, permissions };
  }, []);
  const roleGrants = useData(async () => {
    if (!visible || !requiresPermission || !permission) return null;
    const entries = (await api<CatalogRow[]>("/roles")).filter(role => role.id != null);
    return Promise.all(entries.map(async role => ({
      role, grants: await api<{ permission_id: Key }[]>("/role_permissions/role/" + role.id),
    })));
  }, [visible && requiresPermission && !!permission]);
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  if (!data.data) return <Loading />;

  const { endpoints, permissions, rules } = data.data;
  const chosenEndpoint = endpoints.find(item => endpointKey(item) === endpoint);
  const savedPermission = String(rules.find(rule => endpointKey(rule) === endpoint)?.permission_id ?? "");
  const nextPermission = requiresPermission ? permission : "";
  const selectedPermission = permissions.find(row => String(row.id) === permission);
  const assigned = roleGrants.data?.filter(({ grants }) => grants.some(grant => String(grant.permission_id) === permission)) ?? [];
  const matches = endpoints.filter(item => {
    const key = endpointKey(item);
    return key === endpoint || [key, endpointTitles[key], endpointMethods[item.method]]
      .some(value => value?.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")));
  });
  const changed = nextPermission !== savedPermission;

  function select(value: string) {
    const existing = String(rules.find(rule => endpointKey(rule) === value)?.permission_id ?? "");
    setEndpoint(value); setPermission(existing); setRequiresPermission(!!existing); setMessage("");
  }

  return <div className="java-endpoint-rules">
    <p>Chọn thao tác cần kiểm soát và đặt quyền mà vai trò phải có để gọi API đó.</p>
    <form className="java-endpoint-form" onSubmit={event => {
      event.preventDefault();
      if (!chosenEndpoint || !changed || (requiresPermission && !selectedPermission)) return;
      void action.run(async () => {
        setMessage("");
        await send(url, "PUT", { ...chosenEndpoint, permissionId: nextPermission ? Number(nextPermission) : null });
        setMessage(nextPermission ? "Đã lưu quy tắc cho API này." : "Đã khôi phục quyền mặc định của API.");
        data.reload();
      });
    }}>
      <fieldset disabled={action.busy}>
        <legend>1. Chọn API</legend>
        <label>Tìm thao tác hoặc đường dẫn
          <input type="search" value={search} onChange={event => setSearch(event.target.value)}
            placeholder="Ví dụ: tìm bệnh nhân, tải ảnh, GET /workspace" />
        </label>
        <label>Kết quả tìm kiếm
          <select required value={endpoint} onChange={event => select(event.target.value)}>
            <option value="">{matches.length ? "Chọn một API" : "Không tìm thấy API phù hợp"}</option>
            {matches.map(item => {
              const key = endpointKey(item);
              return <option key={key} value={key}>{endpointTitles[key] ? endpointTitles[key] + " · " : ""}{key}</option>;
            })}
          </select>
        </label>
      </fieldset>
      {chosenEndpoint && <fieldset disabled={action.busy}>
        <legend>2. Đặt điều kiện truy cập</legend>
        <p className="java-endpoint-selection"><strong>{endpointTitles[endpoint] ?? endpointMethods[chosenEndpoint.method] ?? "API đã chọn"}</strong><code>{endpoint}</code></p>
        <label className="java-endpoint-choice"><input type="radio" name="rule-mode" checked={!requiresPermission}
          onChange={() => { setRequiresPermission(false); setMessage(""); }} />
          <span><strong>Dùng quyền mặc định</strong><small>Áp dụng các kiểm tra sẵn có của API.</small></span>
        </label>
        <label className="java-endpoint-choice"><input type="radio" name="rule-mode" checked={requiresPermission}
          onChange={() => { setRequiresPermission(true); setMessage(""); }} />
          <span><strong>Yêu cầu thêm một quyền</strong><small>Chỉ vai trò đã được cấp quyền này mới vượt qua bước kiểm tra bổ sung.</small></span>
        </label>
        {requiresPermission && <>
          <label>Quyền cần có
            <select required value={permission} onChange={event => { setPermission(event.target.value); setMessage(""); }}>
              <option value="">Chọn quyền trong danh mục</option>
              {permissions.filter(row => row.id != null).map(row => <option key={row.id} value={String(row.id)}>
                {permissionTitle(row)}{row.description ? " · " + rowTitle(row) : ""}
              </option>)}
            </select>
          </label>
          {selectedPermission && <div className="java-endpoint-impact">
            <strong>Vai trò đã có quyền này</strong>
            {roleGrants.error ? <ErrorState error={roleGrants.error} retry={roleGrants.reload} /> :
              roleGrants.loading || !roleGrants.data ? <p>Đang kiểm tra vai trò…</p> :
              assigned.length ? <ul>{assigned.map(({ role }) => <li key={role.id}>{roleTitle(role)}</li>)}</ul>
              : <p role="status">Quy tắc này sẽ chặn tất cả vai trò ở bước kiểm tra bổ sung cho đến khi có vai trò được cấp quyền.</p>}
            <button type="button" className="java-inline-link" onClick={() => onManageRoles(Number(selectedPermission.id), permissionTitle(selectedPermission))}>Cấp quyền cho vai trò</button>
          </div>}
        </>}
      </fieldset>}
      {chosenEndpoint && <div className="java-flow-actions">
        <button type="submit" className="btn primary" disabled={!changed || action.busy || data.loading || (requiresPermission && !selectedPermission)}>
          {action.busy ? "Đang lưu…" : "Lưu quy tắc"}
        </button>
        {changed && <button className="btn secondary" type="button" disabled={action.busy} onClick={() => select(endpoint)}>Hoàn tác thay đổi</button>}
      </div>}
      {message && <p role="status">{message}</p>}
      {action.error && <p role="alert" className="inline-error">{action.error}</p>}
    </form>
    <section className="java-saved-endpoints">
      <h3>Quy tắc đã lưu</h3>
      {rules.length ? <ul className="java-role-grants">{rules.map(rule => {
        const key = endpointKey(rule);
        const access = permissions.find(row => String(row.id) === String(rule.permission_id));
        return <li key={key}>
          <div><strong>{endpointTitles[key] ?? key}</strong>{access && <small>{permissionTitle(access)}</small>}</div>
          <button type="button" className="btn secondary" onClick={() => select(key)} aria-label={"Chỉnh quy tắc " + key}>Chỉnh</button>
        </li>;
      })}</ul> : <p className="java-empty">Chưa có API nào yêu cầu quyền bổ sung.</p>}
    </section>
  </div>;
}

function RolePermissions({ id, admin, focusPermission }: { id: Key; admin: boolean; focusPermission?: number }) {
  type Grant = { permission_id: number; name: string; description?: string };
  const path = "/role_permissions/role/" + id;
  const data = useData(async () => {
    const [grants, all] = await Promise.all([api<Grant[]>(path), api<CatalogRow[]>("/permissions")]);
    return { grants, all };
  }, [id]);
  const [selected, setSelected] = useState<number[]>(focusPermission == null ? [] : [focusPermission]);
  const [message, setMessage] = useState("");
  const action = useAction();
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  if (!data.data || data.loading) return <Loading />;
  const { grants, all } = data.data;
  const available = all.filter(row => row.id != null && !grants.some(grant => String(grant.permission_id) === String(row.id)));
  const toGrant = selected.filter(id => available.some(row => Number(row.id) === id));
  return <section className="java-role-access">
    <h4>Quyền đã cấp <small>{grants.length}</small></h4>
    {grants.length ? <ul className="java-role-grants">{grants.map(grant => <li key={grant.permission_id}>
      <div><strong>{grant.description || grant.name}</strong>{grant.description && <small>{grant.name}</small>}</div>
      {!admin && <button className="btn secondary" type="button" disabled={action.busy} aria-label={"Gỡ quyền " + (grant.description || grant.name)}
        onClick={() => void action.run(async () => {
          setMessage("");
          await send(path + "/permission/" + grant.permission_id, "DELETE");
          setMessage("Đã gỡ quyền."); data.reload();
        })}>Gỡ</button>}
    </li>)}</ul> : <p className="java-empty">Vai trò này chưa được cấp quyền.</p>}
    {available.length > 0 && <form onSubmit={event => {
      event.preventDefault();
      if (toGrant.length) void action.run(async () => {
        setMessage("");
        await send("/role_permissions", "POST", { role_id: Number(id), permissions: toGrant });
        setMessage("Đã cấp " + toGrant.length + " quyền."); setSelected([]); data.reload();
      });
    }}>
      <fieldset className="java-role-options">
        <legend>Cấp thêm quyền</legend>
        {available.map(row => {
          const permission = Number(row.id);
          return <label key={permission}>
            <input type="checkbox" checked={selected.includes(permission)} disabled={action.busy}
              onChange={event => setSelected(current => event.target.checked ? [...current, permission] : current.filter(item => item !== permission))} />
            <span><strong>{row.description || rowTitle(row)}</strong>{row.description && <small>{rowTitle(row)}</small>}</span>
          </label>;
        })}
      </fieldset>
      <button className="btn primary" disabled={action.busy || !toGrant.length}>
        {toGrant.length ? "Cấp " + toGrant.length + " quyền" : "Cấp quyền"}
      </button>
    </form>}
    {message && <p role="status">{message}</p>}
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
  </section>;
}
