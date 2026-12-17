import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { api, date, query, send, token } from "./api";
import { useAction, type Key } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

type Context = { occurred_at?: string; context_other?: string; medication_name?: string };
type Episode = Context & { episode_id: string; name: string; description?: string };
type Location = Context & { lesion_location_id: string; body_part: string };
const photoFields = [
  ["itch_score", "Ngứa", 10], ["pain_score", "Đau", 10], ["burn_score", "Bỏng rát", 10],
  ["hives_count", "Số nốt sẩn", 500], ["local_auas", "Chỉ số AUAS tại vị trí", 100],
] as const;
type PhotoField = (typeof photoFields)[number][0];
type Photo = { photo_id: string; attachment_id: string; milestone: string; taken_at?: string } &
  Partial<Record<PhotoField, number | string>>;
type Attachment = { attachment_id: string; medical_record_id?: string; file_name: string;
  description?: string; created_at: string; user_id?: string; file_type?: string };
export const imageAccept = "image/png,image/jpeg,image/webp";
const milestones: Record<string, string> = { start: "Khởi phát", peak: "Cao điểm", resolution: "Thuyên giảm" };

export async function uploadAttachment(file: File, record: Key, description?: string) {
  if (!file.size || file.size > 4 * 1024 * 1024) throw new Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 4 MB.");
  const form = new FormData();
  form.set("file", file);
  form.set("medical_record_id", String(record));
  if (description) form.set("description", description);
  return api<Attachment>("/image-attachments/upload", { method: "POST", body: form });
}
export function ProtectedImage({ id, label }: { id: Key; label: string }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    setImage("");
    setFailed(false);
    async function load() {
      const response = await fetch("/api/v1/image-attachments/view/" + id, {
        headers: { Authorization: "Bearer " + token() }, signal: controller.signal,
      });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error();
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage(url);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return failed ? <p>Không tải được ảnh.</p> : image ? <a href={image} target="_blank" rel="noreferrer">
    <img className="java-case-image" src={image} alt={label} loading="lazy" />
  </a> : <p role="status">Đang tải ảnh…</p>;
}

function LazyDetail({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{label}</summary>{open && children}
  </details>;
}

export function RecordLesions({ record, patient, editable }: { record: Key; patient: boolean; editable: boolean }) {
  const path = "/lesion-episodes";
  const data = useData(() => api<Episode[]>(patient ? path + "/my" + query({ medical_record_id: record })
    : path + "/record/" + record), [record, patient]);
  return <div className="java-editor">
    <h3>Các đợt tổn thương</h3>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      data.data.length ? data.data.map(row => <LazyDetail key={row.episode_id} label={row.name + (row.occurred_at ? " · " + date(row.occurred_at) : "")}>
        <EpisodeDetails id={row.episode_id} record={record} editable={editable} onChanged={data.reload} />
      </LazyDetail>) : <p className="java-empty">Hồ sơ này chưa có đợt tổn thương.</p>}
    {editable && <details><summary>Thêm đợt tổn thương</summary>
      <ContextForm field="name" label="Tên đợt" description onSaved={data.reload}
        onSubmit={body => send(path, "POST", { ...body, medical_record_id: Number(record) })} />
    </details>}
  </div>;
}
function EpisodeDetails({ id, record, editable, onChanged }: { id: string; record: Key; editable: boolean; onChanged: () => void }) {
  const path = "/lesion-episodes/" + id;
  const data = useData(async () => {
    const [episode, locations] = await Promise.all([api<Episode>(path), api<Location[]>("/lesion-locations/episode/" + id)]);
    return { episode, locations };
  }, [id]);
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  if (!data.data) return <Loading />;
  const { episode, locations } = data.data;
  return <div className="java-editor">
    {episode.description && <p>{episode.description}</p>}
    <ContextFacts value={episode} />
    <h4>Vị trí tổn thương</h4>
    {locations.map(loc => <LazyDetail key={loc.lesion_location_id} label={loc.body_part}>
      <LocationDetails loc={loc} episode={id} record={record} editable={editable} onChanged={data.reload} />
    </LazyDetail>)}
    {!locations.length && <p>Chưa ghi nhận vị trí.</p>}
    {editable && <>
      <details><summary>Thêm vị trí</summary><ContextForm field="body_part" label="Vị trí trên cơ thể"
        onSaved={data.reload} onSubmit={body => send("/lesion-locations", "POST", { ...body, episode_id: Number(id) })} /></details>
      <details><summary>Chỉnh sửa đợt tổn thương</summary><ContextForm field="name" label="Tên đợt"
        description initial={episode} onSubmit={body => send(path, "PATCH", body)} onSaved={() => { data.reload(); onChanged(); }} />
        <RemoveButton label="Xóa đợt tổn thương" path={path} onSaved={onChanged} /></details>
    </>}
  </div>;
}
function LocationDetails({ loc, episode, record, editable, onChanged }: {
  loc: Location; episode: string; record: Key; editable: boolean; onChanged: () => void;
}) {
  const path = "/lesion-locations/" + loc.lesion_location_id;
  const photoPath = "/lesion-photos";
  const data = useData(() => api<Photo[]>(photoPath + "/location/" + loc.lesion_location_id), [loc.lesion_location_id]);
  return <div className="java-editor">
    <ContextFacts value={loc} />
    <h4>Ảnh theo dõi</h4>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      <div className="java-gallery">{data.data.map(photo => <article key={photo.photo_id}>
        <ProtectedImage id={photo.attachment_id} label={"Tổn thương · " + milestones[photo.milestone]} />
        <strong>{milestones[photo.milestone] ?? photo.milestone}</strong>
        {photo.taken_at && <p>{date(photo.taken_at)}</p>}
        <dl className="java-photo-metrics">{photoFields.filter(([key]) => photo[key] != null).map(([key, label, max]) =>
          <div key={key}><dt>{label}</dt><dd>{photo[key]}{max === 10 ? "/10" : ""}</dd></div>)}</dl>
        {editable && <>
          <details><summary>Chỉnh thông tin ảnh</summary>
            <PhotoMetadata photo={photo} save={async body => {
              await send(photoPath + "/" + photo.photo_id + "/milestone", "PATCH", body);
              data.reload();
            }} />
          </details>
          <RemoveButton path={photoPath + "/" + photo.photo_id} label="Gỡ ảnh" onSaved={data.reload} />
        </>}
      </article>)}</div>}
    {editable && <>
      <details><summary>Thêm ảnh theo mốc</summary>
        <ImageForm label="Lưu ảnh theo dõi" fields={<><MilestoneField /><PhotoFields /></>} onUpload={async (file, values) => {
          const attachment = await uploadAttachment(file, record);
          await linkUploaded(attachment.attachment_id, () => send(photoPath, "POST", {
            episode_id: Number(episode), location_id: Number(loc.lesion_location_id),
            attachment_id: Number(attachment.attachment_id), milestone: values.get("milestone"),
            ...Object.fromEntries(photoFields.filter(([key]) => values.get(key)).map(([key]) => [key, values.get(key)])),
          }));
          data.reload();
        }} />
      </details>
      <details><summary>Chỉnh sửa vị trí</summary>
        <ContextForm field="body_part" label="Vị trí trên cơ thể" initial={loc} onSaved={onChanged}
          onSubmit={body => send(path, "PATCH", body)} />
        <RemoveButton path={path} label="Xóa vị trí" onSaved={onChanged} />
      </details>
    </>}
  </div>;
}
function MilestoneField({ initial }: { initial?: string }) {
  return <label>Mốc tiến triển<select name="milestone" defaultValue={initial}>
    {Object.entries(milestones).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select></label>;
}
function PhotoFields({ photo }: { photo?: Photo }) {
  return <div className="java-field-grid">{photoFields.map(([key, label, max]) =>
    <label key={key}>{label} (0–{max})<input type="number" name={key} min="0" max={max} defaultValue={photo?.[key] ?? ""} /></label>
  )}</div>;
}
function PhotoMetadata({ photo, save }: { photo: Photo; save: (values: Record<string, string | null>) => Promise<void> }) {
  const action = useAction();
  const [saved, setSaved] = useState(false);
  return <form className="java-form" onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setSaved(false);
    void action.run(async () => {
      await save(Object.fromEntries(Array.from(values, ([key, value]) => [key, String(value).trim() || null])));
      setSaved(true);
    });
  }}><MilestoneField initial={photo.milestone} /><PhotoFields photo={photo} />
    <button className="btn secondary" disabled={action.busy}>Lưu thông tin ảnh</button>
    {action.error && <p className="inline-error" role="alert">{action.error}</p>}
    {saved && <p role="status">Đã cập nhật ảnh.</p>}
  </form>;
}
function ContextFacts({ value }: { value: Context }) {
  return <dl className="java-facts">
    {value.occurred_at && <div><dt>Thời điểm xuất hiện</dt><dd>{date(value.occurred_at)}</dd></div>}
    {value.context_other && <div><dt>Hoàn cảnh</dt><dd>{value.context_other}</dd></div>}
    {value.medication_name && <div><dt>Thuốc đã ghi nhận</dt><dd>{value.medication_name}</dd></div>}
  </dl>;
}
function ContextForm({ field, label, description, initial, onSubmit, onSaved }: {
  field: "name" | "body_part"; label: string; description?: boolean;
  initial?: Context & Partial<Episode & Location>; onSubmit: (body: object) => Promise<unknown>; onSaved: () => void;
}) {
  const action = useAction();
  return <form className="java-form" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = Object.fromEntries([...values].map(([key, value]) => [key, String(value).trim()])
      .filter(([key, value]) => value || (initial && key !== "occurred_at")));
    if (body.occurred_at) body.occurred_at = new Date(body.occurred_at).toISOString().slice(0, 19).replace("T", " ");
    void action.run(async () => { await onSubmit(body); if (!initial) form.reset(); onSaved(); });
  }}>
    <label>{label}<input name={field} required maxLength={100} defaultValue={initial?.[field] ?? ""} /></label>
    <label>Ngày và giờ xuất hiện<input name="occurred_at" type="datetime-local" /></label>
    <label>Hoàn cảnh xuất hiện<input name="context_other" maxLength={255} defaultValue={initial?.context_other ?? ""} /></label>
    <label>Thuốc đã dùng (nếu có)<input name="medication_name" maxLength={100} defaultValue={initial?.medication_name ?? ""} /></label>
    {description && <label>Mô tả diễn biến<textarea name="description" defaultValue={initial?.description ?? ""} rows={3} /></label>}
    <div><button className="btn primary" disabled={action.busy}>Lưu</button></div>
    {action.error && <p className="inline-error" role="alert">{action.error}</p>}
  </form>;
}

export function ImageForm({ label, fields, onUpload }: {
  label: string; fields?: ReactNode; onUpload: (file: File, values: FormData) => Promise<void>;
}) {
  const action = useAction();
  return <form className="java-form" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("file");
    if (file instanceof File) void action.run(async () => { await onUpload(file, values); form.reset(); });
  }}>
    <fieldset className="java-form-fields" disabled={action.busy}>
    <ImagePicker name="file" />
    {fields}<div><button className="btn primary" disabled={action.busy}>{label}</button></div>
    </fieldset>
    {action.error && <p className="inline-error" role="alert">{action.error}</p>}
  </form>;
}
export async function linkUploaded(id: Key, link: () => Promise<unknown>) {
  try { await link(); } catch (fault) {
    await send("/image-attachments/" + id, "DELETE").catch(() => {});
    throw fault;
  }
}
export function RemoveButton({ label, path, onSaved }: { label: string; path: string; onSaved: () => void }) {
  const [pending, setPending] = useState(false);
  const action = useAction();
  return <div className="java-flow-actions">
    <button type="button" className="btn secondary" disabled={action.busy} onClick={() => setPending(!pending)}>{pending ? "Hủy" : label}</button>
    {pending && <button type="button" className="btn secondary" disabled={action.busy} onClick={() => void action.run(async () => {
      await send(path, "DELETE"); setPending(false); onSaved();
    })}>Xác nhận {label.toLowerCase()}</button>}
    {action.error && <p className="inline-error" role="alert">{action.error}</p>}
  </div>;
}
export function RecordAttachments({ record, actorId, editable }: { record: Key; actorId: Key; editable: boolean }) {
  const data = useData(() => api<Attachment[]>("/image-attachments/record/" + record), [record]);
  const action = useAction();
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  return <section className="java-editor">
    <h3>Ảnh đính kèm bệnh án</h3>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      data.data.length ? <div className="java-gallery">{data.data.map(row => <LazyDetail key={row.attachment_id} label={row.file_name}>
        <AttachmentDetail id={row.attachment_id} editable={editable && String(row.user_id) === String(actorId)} onSaved={data.reload} />
      </LazyDetail>)}</div> : <p className="java-empty">Chưa có ảnh đính kèm.</p>}
    {editable && <form className="java-form" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData();
      values.set("medical_record_id", String(record));
      values.set("description", String(new FormData(form).get("description") ?? ""));
      setMessage("");
      void action.run(async () => {
        if (files.length > 10 || files.some(file => !file.size) ||
            files.reduce((bytes, file) => bytes + file.size, 0) > 4 * 1024 * 1024) {
          throw new Error("Chọn tối đa 10 ảnh, tổng kích thước không quá 4 MB.");
        }
        files.forEach(file => values.append("images[]", file));
        await api("/image-attachments/upload-multiple", { method: "POST", body: values });
        setMessage("Đã lưu " + files.length + " ảnh.");
        setFiles([]); form.reset(); data.reload();
      });
    }}>
      <fieldset className="java-form-fields" disabled={action.busy}>
      <ImagePicker name="files" multiple count={files.length} hint="Tối đa 10 ảnh JPG, PNG hoặc WebP, tổng dung lượng 4 MB."
        onFiles={chosen => { setFiles(chosen); setMessage(""); action.clearError(); }} />
      {!!files.length && <ul className="java-list">{files.map((file, index) => <li key={index}>{file.name}</li>)}</ul>}
      <label>Mô tả chung<input name="description" maxLength={255} /></label>
      <div><button className="btn primary" disabled={action.busy || !files.length}>
        {action.busy ? "Đang tải ảnh…" : files.length ? "Tải " + files.length + " ảnh" : "Tải ảnh lên"}
      </button></div>
      </fieldset>
      {action.error && <p className="inline-error" role="alert">{action.error}</p>}
      {message && <p role="status">{message}</p>}
    </form>}
  </section>;
}
function AttachmentDetail({ id, editable, onSaved }: { id: Key; editable: boolean; onSaved: () => void }) {
  const path = "/image-attachments/" + id;
  const data = useData(() => api<Attachment>(path), [id]);
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  if (!data.data) return <Loading />;
  return <div className="java-editor"><ProtectedImage id={id} label={data.data.file_name} />
    {data.data.description && <p>{data.data.description}</p>}
    <dl className="java-photo-metrics">
      <div><dt>Ngày tải lên</dt><dd>{date(data.data.created_at)}</dd></div>
      {data.data.file_type && <div><dt>Định dạng</dt><dd>{data.data.file_type}</dd></div>}
    </dl>
    {editable && <RemoveButton label="Xóa tệp" path={path} onSaved={onSaved} />}
  </div>;
}

function ImagePicker({ name, multiple = false, count, hint = "Ảnh JPG, PNG hoặc WebP, tối đa 4 MB.", onFiles }: {
  name: string; multiple?: boolean; count?: number; hint?: string; onFiles?: (files: File[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setPicked([]);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const total = count ?? picked.length;
  return <label className="java-dropzone" data-filled={total > 0 || undefined}>
    <input ref={input} className="java-sr-only" type="file" name={name} accept={imageAccept} multiple={multiple} required
      onChange={event => { const files = Array.from(event.target.files ?? []); setPicked(files.map(file => file.name)); onFiles?.(files); }} />
    <ImagePlus size={22} aria-hidden="true" />
    <span><strong>{total ? "Đã chọn " + total + " ảnh · bấm để đổi" : multiple ? "Chọn ảnh từ máy" : "Chọn một ảnh từ máy"}</strong>
      <small>{!multiple && picked[0] ? picked[0] : hint}</small></span>
  </label>;
}
