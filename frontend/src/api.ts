/// <reference types="vite/client" />
export type Row = Record<string, any>;
export interface Page {
  items: Row[];
  total_records: string;
  page: string;
  limit: string;
}
export interface System {
  mode: "demo" | "database";
  database_read_only: string;
  dynamic_forms: string;
  lab_requests: string;
  workspace_storage: string | null;
}
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
const messages: Record<string, string> = {
  "3002": "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  "3003": "Vui lòng đăng nhập để tiếp tục.",
  "3007": "Không tìm thấy tài khoản đang hoạt động.",
  "3008": "Số điện thoại hoặc mật khẩu chưa đúng.",
  "3009": "Mật khẩu hiện tại chưa đúng.",
  "3101": "Bạn chưa được cấp quyền thực hiện thao tác này.",
  "3105": "Chỉ bác sĩ phụ trách được thực hiện thao tác này.",
  "3106": "Bạn không có quyền truy cập dữ liệu này.",
  "3200": "DB dùng chung đang ở chế độ chỉ đọc. Không có dữ liệu nào được ghi.",
  "4003": "Bệnh án đã đóng, không thể chỉnh sửa.",
  "4004": "Bệnh án không ở trạng thái cho phép.",
  "4005": "Bệnh án đã được bác sĩ khác tiếp nhận.",
  "4105": "Biểu mẫu đã được sử dụng. Hãy tạo phiên bản mới.",
  "5002": "Ngày này đã có điểm UAS.",
  "4200": "Chức năng này chưa có nguồn lưu trữ trong DB hiện tại.",
  "6003": "Ảnh phải có dung lượng tối đa 5 MB.",
  "2005": "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
};
export const token = () => sessionStorage.getItem("drmayday.token");
export type ApiEnvelope<T> = { data: T; total?: number | string };
export async function apiEnvelope<T = Row>(
  path: string,
  options: RequestInit = {},
): Promise<ApiEnvelope<T>> {
  const headers = new Headers(options.headers);
  const publicAuth = ["/auth/login", "/auth/signup", "/auth/forgot-password", "/auth/reset-password"].includes(path);
  const credential = token();
  if (credential && !publicAuth) headers.set("Authorization", "Bearer " + credential);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch("/api/v1" + path, { ...options, headers });
  } catch {
    throw new Error("Không kết nối được API. Hãy kiểm tra backend và thử lại.");
  }
  const result = await response
    .json()
    .catch(() => ({ code: "9999", message: "Phản hồi máy chủ không hợp lệ" }));
  const screening = path === "/medical-records/classify-questions" || path === "/medical-records/classify";
  if (screening && response.ok && result.code == null) {
    return { data: (result.data ?? result) as T, total: result.total };
  }
  const javaError = import.meta.env.VITE_MAYDAY_BACKEND === "java"
    && String(result.code) !== "1000" && String(result.code) !== "1001";
  if (!response.ok || javaError) {
    if (response.status === 401 && !publicAuth)
      window.dispatchEvent(new Event("session-expired"));
    const detail = result.errors
      ?.map((e: Row) => `${e.field || "Dữ liệu"}: ${e.message}`)
      .join("; ");
    throw new ApiError(
      result.code,
      [502, 503, 504].includes(response.status) && path === "/auth/login"
        ? "Máy chủ đang khởi động hoặc bận. Vui lòng thử đăng nhập lại sau ít giây."
        : messages[result.code] || detail || result.message,
      response.status,
    );
  }
  return result as ApiEnvelope<T>;
}
export async function api<T = Row>(path: string, options?: RequestInit): Promise<T> {
  return (await apiEnvelope<T>(path, options)).data;
}
export const send = <T = Row>(path: string, method: string, body?: unknown) =>
  api<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
export const query = (p: Record<string, unknown>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p))
    if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  return "?" + s.toString();
};
export const date = (v?: string) => {
  if (!v) return "—";
  const d = new Date(v.length === 10 ? v + "T12:00:00+07:00" : v);
  return isNaN(d.getTime())
    ? "—"
    : new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(d);
};
export const statusLabels: Record<string, string> = {
  pending: "Chờ tiếp nhận",
  in_progress: "Đang khám",
  completed: "Đã hoàn tất",
  draft: "Bản nháp",
  cancelled: "Đã hủy",
  DANG_DIEU_TRI: "Đang điều trị",
  HOAN_THANH: "Hoàn thành",
  HUY: "Đã hủy",
};
