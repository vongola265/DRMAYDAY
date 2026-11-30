import { useState } from "react";
import { Building2, ClipboardList, DoorOpen, KeyRound, ListChecks, Search, ShieldCheck, UsersRound, Waypoints } from "lucide-react";
import { AdminEditor, EndpointPermissions, isStaffRow, rowKey, rowTitle as title, type CatalogRow, type OrganizationScope } from "./javaAdminEditor";
import { api, apiEnvelope, date, query as params } from "./api";
import { items, roles, type Listing } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";
import { JavaPagination } from "./javaPatients";

const catalogs = [
  ["users", "Tài khoản", "/admin/users", UsersRound],
  ["roles", "Vai trò và quyền", "/roles", ShieldCheck],
  ["permissions", "Danh mục quyền", "/permissions", KeyRound],
  ["branches", "Chi nhánh", "/branches", Building2],
  ["departments", "Khoa / phòng ban", "/departments", Waypoints],
  ["rooms", "Phòng khám", "/rooms", DoorOpen],
  ["templates", "Mẫu bệnh án", "/templates/all?limit=100", ClipboardList],
] as const;

function activity(value: CatalogRow["is_active"]) {
  if (value === undefined || value === null) return;
  return value === true || value === 1 || value === "1" || value === "true";
}

export function Administration() {
  const [selected, setSelected] = useState<(typeof catalogs)[number][0]>("users");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [editor, setEditor] = useState<CatalogRow | "new" | null>(null);
  const accounts = selected === "users";
  const isRoles = selected === "roles";
  const [apiRules, setApiRules] = useState(false);
  const [apiRuleOpened, setApiRuleOpened] = useState(false);
  const [rolePermissionFocus, setRolePermissionFocus] = useState<{ id: number; name: string } | null>(null);
  const [scope, setScope] = useState<OrganizationScope>({});
  const [scopeTitle, setScopeTitle] = useState("");
  const offices = selected === "branches" || selected === "departments" || selected === "rooms";
  const lookupOffices = useData(async () => {
    if (!offices) return null;
    const [branches, departments] = await Promise.all([api<CatalogRow[]>("/branches"), api<CatalogRow[]>("/departments")]);
    return { branches, departments };
  }, [offices]);
  function openCatalog(id: typeof selected, options: { apiRules?: boolean; scope?: OrganizationScope; label?: string; role?: string } = {}) {
    setSelected(id); setPage(1); setSearch(""); setStatus(""); setRole(options.role ?? ""); setEditor(null);
    setApiRules(!!options.apiRules); setScope(options.scope ?? {}); setScopeTitle(options.label ?? "");
    setRolePermissionFocus(null);
    if (options.apiRules) setApiRuleOpened(true);
  }
  function organizationFor(row: CatalogRow): OrganizationScope {
    if (selected === "branches") return { branch_id: row.id };
    if (selected === "departments") return { branch_id: row.branch_id, department_id: row.id };
    return { branch_id: row.branch_id, department_id: row.department_id, room_id: row.id };
  }
  function organizationParent(row: CatalogRow) {
    const lookup = lookupOffices.data;
    const collection = selected === "rooms" ? lookup?.departments : lookup?.branches;
    const target = selected === "rooms" ? row.department_id : row.branch_id;
    if (selected === "rooms" && target == null) return "Chưa gán khoa";
    const parent = collection?.find(item => item.id != null && String(item.id) === String(target));
    return parent ? title(parent) : "—";
  }
  const roleList = useData(() => api<CatalogRow[]>("/roles"), []);
  const catalog = catalogs.find(entry => entry[0] === selected) ?? catalogs[0];
  const query = search.trim().toLocaleLowerCase("vi");
  const data = useData(() => apiRules ? Promise.resolve(null) : apiEnvelope<Listing<CatalogRow>>(accounts
    ? "/admin/users" + params({ page, limit: 10, keyword: query, is_active: status, role_id: role, ...scope })
    : catalog[2] + (selected === "departments" && scope.branch_id ? params({ branch_id: scope.branch_id }) :
      selected === "rooms" && (scope.branch_id || scope.department_id)
        ? params({ branch_id: scope.branch_id, department_id: scope.department_id }) : "")),
  [selected, apiRules, scope, accounts ? page : 0, accounts ? query : "", accounts ? status : "", accounts ? role : ""]);
  const rows = items(data.data?.data);
  const found = accounts ? rows : rows.filter(row => [title(row), roles[row.name ?? ""], row.phone, row.username, row.code_template, row.role_name, row.description]
    .some(value => value?.toLocaleLowerCase("vi").includes(query)));
  const visible = accounts ? found : found.slice((page - 1) * 10, page * 10);
  const total = accounts ? Number(data.data?.total ?? rows.length) : found.length;

  return <section className="java-page">
    <div className="java-heading"><h1>Quản trị hệ thống</h1></div>
    <div className="java-administration">
      <nav className="java-card java-admin-menu" aria-label="Danh mục quản trị">
        {catalogs.filter(([id]) => id !== "permissions").map(([id, label, , Icon]) => <button key={id} type="button"
          aria-current={id === selected ? "page" : undefined} onClick={() => openCatalog(id)}>
          <Icon size={18} aria-hidden="true" /> {label}
        </button>)}
        <details className="java-admin-advanced">
          <summary>Cấu hình nâng cao</summary>
          <button type="button" aria-current={selected === "permissions" && !apiRules ? "page" : undefined} onClick={() => openCatalog("permissions")}>
            <KeyRound size={18} aria-hidden="true" /> Danh mục quyền
          </button>
          <button type="button" aria-current={apiRules ? "page" : undefined} onClick={() => openCatalog("permissions", { apiRules: true })}>
            <ListChecks size={18} aria-hidden="true" /> Quy tắc theo API
          </button>
        </details>
      </nav>
      <section className="java-card java-directory java-admin-results">
        {apiRuleOpened && <div hidden={!apiRules}>
          <header className="java-panel-title"><h2>Quy tắc theo API</h2></header>
          <EndpointPermissions visible={apiRules} onManageRoles={(id, name) => {
            openCatalog("roles");
            setRolePermissionFocus({ id, name });
          }} />
        </div>}
        {!apiRules && <>
        <header className="java-panel-title"><h2>{catalog[1]}</h2>
          {data.data && !data.loading && <span aria-live="polite">{total} mục</span>}
          <button className="btn primary" onClick={() => setEditor("new")}>
            {accounts && scope.branch_id ? "Thêm nhân viên" : selected === "branches" ? "Thêm chi nhánh"
              : selected === "departments" ? "Thêm khoa / phòng ban" : selected === "rooms" ? "Thêm phòng khám" : "Thêm mới"}
          </button>
        </header>
        {scopeTitle && <div className="java-admin-scope">
          <strong>{scopeTitle}</strong>
          <button type="button" className="java-inline-link" onClick={() => openCatalog(selected)}>Xem tất cả</button>
        </div>}
        {selected === "permissions" && <p className="java-admin-guide">
          Đặt mã và mô tả cho từng quyền. Để cấp quyền cho người dùng, mở <button type="button" className="java-inline-link"
            onClick={() => openCatalog("roles")}>Vai trò và quyền</button>.
        </p>}
        {isRoles && (rolePermissionFocus ? <div className="java-admin-scope">
          <span>Chọn vai trò để cấp quyền <strong>{rolePermissionFocus.name}</strong>.</span>
          <button type="button" className="java-inline-link" onClick={() => openCatalog("permissions", { apiRules: true })}>Quay lại quy tắc API</button>
        </div> : <p className="java-admin-guide">Chọn vai trò để xem và thay đổi các quyền được cấp cho mọi tài khoản thuộc vai trò đó.</p>)}
        <div className="java-admin-toolbar">
          <label className="java-directory-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label={"Tìm trong " + catalog[1].toLowerCase()} placeholder={accounts ? "Họ tên, số điện thoại hoặc vai trò" : "Tìm theo tên hoặc mã"}
              value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
          </label>
          {accounts && <div className="java-admin-filters" role="group" aria-label="Bộ lọc tài khoản">
            <select aria-label="Lọc vai trò tài khoản" value={role}
              onChange={event => { setRole(event.target.value); setPage(1); }}>
              <option value="">Mọi vai trò</option>
              {roleList.data?.map(item => <option value={item.id} key={item.id}>{roles[item.name ?? ""] ?? title(item)}</option>)}
            </select>
            <select aria-label="Lọc trạng thái tài khoản" value={status}
              onChange={event => { setStatus(event.target.value); setPage(1); }}>
              <option value="">Mọi trạng thái</option><option value="1">Đang hoạt động</option><option value="0">Đã tắt</option>
            </select>
          </div>}
        </div>
        {editor && <AdminEditor key={selected + (editor === "new" ? "-new" : rowKey(editor, selected))} catalog={selected}
          label={catalog[1]} row={editor === "new" ? undefined : editor} organization={scope} focusPermission={rolePermissionFocus?.id} onClose={() => setEditor(null)}
          onSaved={created => { setEditor(created ?? null); data.reload(); }} onAssignmentSaved={data.reload} />}
        {data.error ? <ErrorState error={data.error} retry={data.reload} /> : data.loading ? <Loading /> :
          visible.length ? <table className="java-data-table java-admin-table">
            <thead><tr><th scope="col">{accounts ? "Họ và tên" : "Tên"}</th>
              <th scope="col">{accounts ? "Số điện thoại" : selected === "departments" ? "Chi nhánh" : selected === "rooms" ? "Khoa / phòng ban" : "Mô tả"}</th>
              <th scope="col">{accounts ? "Vai trò" : isRoles || offices ? "Thao tác" : "Ngày tạo"}</th>{!isRoles && !offices && <th scope="col">Trạng thái</th>}</tr></thead>
            <tbody>{visible.map((row, index) => {
              const enabled = activity(row.is_active ?? row.active);
              return <tr key={row.id ?? row.user_id ?? row.code_template ?? index}>
                <td><button type="button" className="java-inline-link" onClick={() => setEditor(row)}>{isRoles ? roles[row.name ?? ""] ?? title(row) : title(row)}</button>{accounts && row.user_id != null && <small>TK-{row.user_id}</small>}</td>
                <td>{accounts ? row.phone || "—" : selected === "departments" || selected === "rooms" ? organizationParent(row)
                  : row.code_template ?? row.description ?? row.address ?? "—"}</td>
                <td>{isRoles ? <div className="java-admin-row-actions">
                  <button type="button" className="btn secondary" onClick={() => setEditor(row)}
                    aria-label={"Phân quyền " + (roles[row.name ?? ""] ?? title(row))}>Phân quyền</button>
                  <button type="button" className="java-inline-link" onClick={() => openCatalog("users", { role: String(row.id), label: roles[row.name ?? ""] ?? title(row) })}>Xem tài khoản</button>
                </div> : offices ? <div className="java-admin-row-actions">
                  {selected !== "rooms" && <button type="button" className="btn secondary"
                    onClick={() => openCatalog(selected === "branches" ? "departments" : "rooms", { scope: organizationFor(row), label: title(row) })}>
                    {selected === "branches" ? "Xem khoa" : "Xem phòng khám"}
                  </button>}
                  {selected === "rooms" && row.department_id == null ? <button type="button" className="java-inline-link"
                    onClick={() => setEditor(row)}>Gán khoa</button> : <button type="button" className="java-inline-link"
                    onClick={() => openCatalog("users", { scope: organizationFor(row), label: title(row) })}>Xem nhân sự</button>}
                </div> : accounts ? <div className="java-admin-row-actions">
                  <span>{roles[row.role_name ?? ""] ?? row.role_name ?? "—"}</span>
                  {isStaffRow(row) && <button type="button" className="java-inline-link"
                    aria-label={"Phân công " + title(row)} onClick={() => setEditor(row)}>Phân công</button>}
                </div> : date(row.created_at)}</td>
                {!isRoles && !offices && <td>{enabled === undefined ? "—" : <span className="java-status" data-status={enabled ? "in_progress" : "cancelled"}>
                  {enabled ? "Đang hoạt động" : "Đã tắt"}
                </span>}</td>}
              </tr>;
            })}</tbody>
          </table> : <p className="java-empty">{query ? "Không tìm thấy kết quả phù hợp." : "Chưa có dữ liệu."}</p>}
        {(page > 1 || total > 10) && <JavaPagination page={page} next={page * 10 < total}
          busy={data.loading} onPage={setPage} />}
        </>}
      </section>
    </div>
  </section>;
}
