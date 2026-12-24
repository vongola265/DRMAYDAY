import { useState, type FormEvent } from "react";
import { api, send } from "./api";
import { useAction } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

type Profile = {
  full_name: string; phone?: string; gender?: string; date_of_birth?: string;
  hamlet_address?: string; commune_address?: string; city_address?: string; ethnic?: string;
  work_place?: string; career?: string; health_insurance_number?: string; health_insurance_validate?: string;
  next_of_kin_name?: string; next_of_kin_phone?: string;
};
const contact = [
  ["hamlet_address", "Số nhà, thôn hoặc đường"], ["commune_address", "Xã / phường"],
  ["city_address", "Tỉnh / thành phố"],
] as const;
const patientFields = [
  ["career", "Nghề nghiệp"], ["ethnic", "Dân tộc"],
  ["health_insurance_number", "Số thẻ BHYT"], ["health_insurance_validate", "BHYT có giá trị đến", "date"],
  ["next_of_kin_name", "Họ tên và địa chỉ người thân"], ["next_of_kin_phone", "Số điện thoại người thân", "tel"],
] as const;

export function AccountSettings({ patient, onSaved }: { patient: boolean; onSaved: () => void }) {
  const data = useData(() => api<Profile>("/profile"), []);
  const edit = useAction();
  const password = useAction();
  const [profileSaved, setProfileSaved] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(Array.from(new FormData(form),
      ([key, value]) => [key, String(value).trim() || null]));
    if (typeof body.full_name !== "string" || !body.full_name) return;
    setProfileSaved(false);
    void edit.run(async () => {
      await send("/profile", "PUT", body);
      setProfileSaved(true);
      onSaved();
    });
  }
  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    setPasswordSaved(false);
    void password.run(async () => {
      if (body.new_password !== body.confirm_password) throw new Error("Mật khẩu xác nhận chưa khớp.");
      await send("/auth/change-password", "POST", body);
      form.reset();
      setPasswordSaved(true);
    });
  }
  const profile = data.data;
  return <div className="java-settings-grid">
    <section className="java-card">
      <h2>Chỉnh sửa thông tin</h2>
      {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !profile ? <Loading /> :
        <form className="java-form" onSubmit={update} onChange={() => { setProfileSaved(false); edit.clearError(); }}>
          <fieldset className="java-form-fields" disabled={edit.busy}>
          {patient && <label>Số điện thoại đăng nhập<input type="tel" value={profile.phone ?? ""} readOnly /></label>}
          <label>Họ và tên<input name="full_name" required maxLength={100} autoComplete="name" defaultValue={profile.full_name} /></label>
          <label>Giới tính<select name="gender" defaultValue={/^(nu|nữ|female)$/i.test(profile.gender ?? "") ? "female"
            : /^(nam|male)$/i.test(profile.gender ?? "") ? "male" : /^(kh|khác|other)$/i.test(profile.gender ?? "") ? "other" : ""}>
            <option value="">Chưa khai báo</option><option value="male">Nam</option><option value="female">Nữ</option><option value="other">Khác</option>
          </select></label>
          <label>Ngày sinh<input type="date" name="date_of_birth" defaultValue={profile.date_of_birth}
            max={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" })} /></label>
          {!patient && <label>Nơi làm việc tự khai
            <input id="profile-work-place" name="work_place" maxLength={255} aria-describedby="profile-work-place-help"
              autoComplete="organization" defaultValue={profile.work_place ?? ""} />
            <small id="profile-work-place-help">Thông tin do bạn cập nhật trong hồ sơ cá nhân.</small>
          </label>}
          {contact.map(([key, label]) => <label key={key}>{label}
            <input name={key} maxLength={255} defaultValue={profile[key] ?? ""} /></label>)}
          {patient && patientFields.map(([key, label, type]) => <label key={key}>{label}
            <input name={key} type={type ?? "text"} maxLength={255} defaultValue={profile[key] ?? ""} /></label>)}
          {edit.error && <p role="alert" className="inline-error">{edit.error}</p>}
          {profileSaved && <p role="status">Đã cập nhật thông tin.</p>}
          <div><button className="btn primary" disabled={edit.busy}>Lưu thông tin</button></div>
          </fieldset>
        </form>}
    </section>
    <section className="java-card">
      <h2>Đổi mật khẩu</h2>
      <form className="java-form" onSubmit={changePassword} onChange={() => { setPasswordSaved(false); password.clearError(); }}>
        <fieldset className="java-form-fields" disabled={password.busy}>
        <label>Mật khẩu hiện tại<input name="old_password" type="password" required autoComplete="current-password" /></label>
        <label>Mật khẩu mới<input name="new_password" type="password" minLength={6} required autoComplete="new-password" /></label>
        <label>Nhập lại mật khẩu mới<input name="confirm_password" type="password" minLength={6} required autoComplete="new-password" /></label>
        {password.error && <p role="alert" className="inline-error">{password.error}</p>}
        {passwordSaved && <p role="status">Đã đổi mật khẩu.</p>}
        <div><button className="btn secondary" disabled={password.busy}>Đổi mật khẩu</button></div>
        </fieldset>
      </form>
    </section>
  </div>;
}

export function PatientSignup() {
  const action = useAction();
  const [complete, setComplete] = useState(false);
  return <main className="java-width java-body java-signup">
    <a href="/">← Về đăng nhập</a>
    <section className="java-card">
      <h1>Đăng ký tài khoản bệnh nhân</h1>
      {complete ? <p role="status">Tài khoản đã được tạo. <a href="/">Đăng nhập để mở hồ sơ</a>.</p> :
        <form className="java-form" onChange={action.clearError} onSubmit={event => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          void action.run(async () => {
            if (values.password !== values.confirm_password) throw new Error("Mật khẩu xác nhận chưa khớp.");
            await send("/auth/signup", "POST", {
              full_name: String(values.full_name).trim(), phone: String(values.phone).trim(), password: values.password,
            });
            setComplete(true);
          });
        }}>
          <fieldset className="java-form-fields" disabled={action.busy}>
          <label>Họ và tên<input name="full_name" required maxLength={100} autoComplete="name" /></label>
          <label>Số điện thoại<input name="phone" type="tel" required pattern="0[35789][0-9]{8}" autoComplete="tel" /></label>
          <label>Mật khẩu<input name="password" type="password" required minLength={6} maxLength={64} autoComplete="new-password" /></label>
          <label>Nhập lại mật khẩu<input name="confirm_password" type="password" required minLength={6} maxLength={64} autoComplete="new-password" /></label>
          {action.error && <p className="inline-error" role="alert">{action.error}</p>}
          <div><button className="btn primary" disabled={action.busy}>Đăng ký</button></div>
          </fieldset>
        </form>}
    </section>
  </main>;
}
