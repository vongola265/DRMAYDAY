import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  X,
  LoaderCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  Inbox,
  AlertCircle,
  ArrowUpRight,
  LockKeyhole,
} from "lucide-react";
import { send, type Row, type System } from "./api";
export interface AppContextValue {
  user: Row;
  caps: string[];
  system: System;
  writable: boolean;
  notify: (message: string, error?: boolean) => void;
  refreshSession: () => Promise<void>;
}
export const AppContext = createContext<AppContextValue>(null!);
export const useApp = () => useContext(AppContext);
export const navigate = (route: string) => {
  window.location.hash = "/" + route;
};
export function useData<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    loader()
      .then((v) => {
        if (active) setData(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [...deps, revision]);
  return { data, error, loading, reload: () => reload((v) => v + 1) };
}
export function Loading() {
  return (
    <div className="state">
      <LoaderCircle className="spin" size={24} />
      <span>Đang tải dữ liệu…</span>
    </div>
  );
}
export function Empty({
  title = "Chưa có dữ liệu",
  detail,
  action,
}: {
  title?: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state">
      <span className="empty-icon">
        <Inbox size={26} />
      </span>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return (
    <div className="state error-state" role="alert">
      <AlertCircle size={26} />
      <strong>Không tải được dữ liệu</strong>
      <p>{error}</p>
      <button className="btn secondary" onClick={retry}>
        Thử lại
      </button>
    </div>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Badge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    pending: "Chờ tiếp nhận",
    in_progress: "Đang khám",
    completed: "Đã hoàn tất",
    draft: "Bản nháp",
    cancelled: "Đã hủy",
    DANG_DIEU_TRI: "Đang điều trị",
  };
  return (
    <span className={"badge " + status}>
      <i />
      {labels[status] || status}
    </span>
  );
}
export function Avatar({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  return (
    <span className={"avatar " + (small ? "small" : "")}>
      {name
        .replace(/\(mẫu\)|BS\./g, "")
        .trim()
        .split(" ")
        .slice(-2)
        .map((x) => x[0])
        .join("")}
    </span>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder = "Tìm kiếm…",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-box">
      <Search size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          className="icon-btn"
          aria-label="Xóa tìm kiếm"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
export function Pager({
  page,
  total,
  limit = 10,
  onChange,
}: {
  page: number;
  total: number;
  limit?: number;
  onChange: (p: number) => void;
}) {
  return (
    <div className="pager">
      <span>
        {total
          ? `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} trong ${total} kết quả`
          : "0 kết quả"}
      </span>
      <div>
        <button
          className="icon-btn"
          aria-label="Trang trước"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        <span>
          Trang {page} / {Math.max(1, Math.ceil(total / limit))}
        </span>
        <button
          className="icon-btn"
          aria-label="Trang sau"
          disabled={page * limit >= total}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    ref.current?.focus();
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const elements = ref.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        );
        if (!elements?.length) return;
        const first = elements[0],
          last = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", fn);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", fn);
      document.body.style.overflow = old;
      before?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        className={"modal " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            aria-label="Đóng hộp thoại"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export interface Field {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
  defaultValue?: any;
  min?: number;
  max?: number;
  help?: string;
}
export function DataForm({
  fields,
  onSubmit,
  submit = "Lưu thay đổi",
  onCancel,
  initial = {},
  allowReadOnly = false,
  disabled = false,
}: {
  fields: Field[];
  onSubmit: (v: Row) => Promise<unknown>;
  submit?: string;
  onCancel?: () => void;
  initial?: Row;
  allowReadOnly?: boolean;
  disabled?: boolean;
}) {
  const { writable, notify } = useApp();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const raw = new FormData(e.currentTarget),
      values: Row = {};
    for (const f of fields) {
      const v = raw.get(f.name);
      if (f.type === "checkbox") values[f.name] = raw.has(f.name);
      else if (v !== "" && v !== null)
        values[f.name] = f.type === "number" ? Number(v) : String(v);
    }
    setBusy(true);
    try {
      await onSubmit(values);
    } catch (e: any) {
      setError(e.message);
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="data-form">
      <div className="form-grid">
        {fields.map((f) => (
          <label className={f.type === "textarea" ? "full" : ""} key={f.name}>
            <span>
              {f.label}
              {f.required && <b className="required"> *</b>}
            </span>
            {f.type === "select" ? (
              <select
                name={f.name}
                required={f.required}
                defaultValue={initial[f.name] ?? f.defaultValue ?? ""}
              >
                <option value="">Chọn…</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                name={f.name}
                required={f.required}
                rows={4}
                maxLength={2000}
                defaultValue={initial[f.name] ?? f.defaultValue}
              />
            ) : f.type === "checkbox" ? (
              <input
                className="checkbox"
                type="checkbox"
                name={f.name}
                defaultChecked={
                  initial[f.name] !== undefined
                    ? initial[f.name] === true || initial[f.name] === "true"
                    : f.defaultValue === true
                }
              />
            ) : (
              <input
                name={f.name}
                type={f.type || "text"}
                required={f.required}
                min={f.min}
                max={f.max}
                step={f.type === "number" ? "any" : undefined}
                maxLength={f.type === "password" ? 72 : 2000}
                minLength={f.type === "password" ? 6 : undefined}
                placeholder={f.placeholder}
                defaultValue={initial[f.name] ?? f.defaultValue}
              />
            )}
            {f.help && <small>{f.help}</small>}
          </label>
        ))}
      </div>
      {error && (
        <div className="inline-error" role="alert">
          {error}
        </div>
      )}
      {!writable && !allowReadOnly && (
        <p className="muted">
          <LockKeyhole size={14} /> Kết nối DB hiện tại chỉ cho phép xem dữ
          liệu.
        </p>
      )}
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn secondary" onClick={onCancel}>
            Hủy
          </button>
        )}
        <button
          className="btn primary"
          disabled={busy || disabled || (!writable && !allowReadOnly)}
        >
          {busy ? <LoaderCircle className="spin" size={16} /> : null}
          {submit}
        </button>
      </div>
    </form>
  );
}
export function TableLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="text-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={15} />
    </button>
  );
}

export function DeleteDialog({
  endpoint,
  label,
  onClose,
  onDeleted,
}: {
  endpoint: string;
  label: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { notify } = useApp();
  return (
    <Modal title="Xóa mục" onClose={onClose}>
      <p className="hint">
        Xóa “{label}”? Nếu có dữ liệu liên quan, hệ thống sẽ giữ nguyên và trả
        về lỗi ràng buộc.
      </p>
      <DataForm
        fields={[]}
        submit="Xác nhận xóa"
        onCancel={onClose}
        onSubmit={async () => {
          await send(endpoint, "DELETE");
          notify("Đã xóa mục.");
          onDeleted();
        }}
      />
    </Modal>
  );
}
