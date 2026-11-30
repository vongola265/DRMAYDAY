import { useState } from "react";

export type Key = string | number;
export type Person = { id: Key; full_name: string; phone: string; role_name: string; kind: "patient" | "staff" };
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
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu dữ liệu.");
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}
