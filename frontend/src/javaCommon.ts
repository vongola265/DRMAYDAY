import { useRef, useState } from "react";

export type Key = string | number;
export type Person = { id: Key; account_id?: Key; full_name: string; phone: string; role_name: string; kind: "patient" | "staff" };
export type Listing<T> = T[] | { items?: T[]; data?: T[]; total?: number | string };

export const roles: Record<string, string> = {
  admin: "Quản trị viên", bac_si: "Bác sĩ", doctor: "Bác sĩ",
  dieu_duong: "Điều dưỡng", nurse: "Điều dưỡng", benh_nhan: "Bệnh nhân",
  patient: "Bệnh nhân", ky_thuat_vien: "Kỹ thuật viên",
};
export const items = <T,>(value: Listing<T> | null | undefined): T[] =>
  Array.isArray(value) ? value : value?.items ?? value?.data ?? [];

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function run(action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu dữ liệu.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error, clearError: () => setError("") };
}

/** Tên loại bệnh án hiển thị cho người dùng. */
export function recordTitle(type?: string) {
  return type === "CAP" ? "Mề đay cấp" : type === "MAN" ? "Mề đay mạn" : type === "TUY_CHINH" ? "Bệnh án theo mẫu" : "Hồ sơ khám";
}
