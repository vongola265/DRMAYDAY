import { ChevronDown } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, send } from "./api";
import { useAction } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

export type Option = { option_text: string; option_value: string; order?: string; id?: string | number };
export type TemplateQuestion = {
  question_id: string; question_text: string; order: string; type_question: string;
  answer_question_id?: string | number;
  options?: Option[]; is_required?: string | boolean; unit?: string;
  placeholder?: string; help_text?: string; parent_question_id?: string; show_if_answer?: string;
};
export type TemplateSection = { section_id: string; title: string; order: string; description?: string;
  questions?: TemplateQuestion[] };
export type TemplateDetail = { id?: string | number; name: string; code_template: string; in_use?: boolean; sections?: TemplateSection[];
  description?: string; version?: string | number; is_active?: string | number | boolean; template_type?: string;
  status?: string; sharing?: string; author_id?: string | number; author_name?: string; editable?: boolean; owned?: boolean };
export const enabled = (value: unknown) => value === true || value === "1" || value === "true" || value === 1;
export const sorted = <T extends { order?: string },>(rows?: T[]) =>
  [...(rows ?? [])].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
const inputTypes: Record<string, string> = {
  text: "Văn bản ngắn", textarea: "Văn bản dài", number: "Số", date: "Ngày",
  boolean: "Có / Không", radio: "Chọn một", select: "Danh sách thả xuống", checkbox: "Chọn nhiều",
};
const statusLabels: Record<string, string> = { NHAP: "Bản nháp", DANG_DUNG: "Đang dùng", NGUNG_DUNG: "Ngừng dùng" };
const choiceType = (value: string) => ["select", "radio", "checkbox"].includes(value);

export function conditionValues(value?: string) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return (Array.isArray(parsed) ? parsed : [parsed]).map(String);
  } catch {
    return [];
  }
}

function ConditionLabel({ question, questions }: { question: TemplateQuestion; questions: TemplateQuestion[] }) {
  if (!question.parent_question_id) return null;
  const parent = questions.find(candidate => String(candidate.question_id) === String(question.parent_question_id) ||
    String(candidate.answer_question_id) === String(question.parent_question_id));
  const labels = conditionValues(question.show_if_answer).map(value => parent?.options?.find(option =>
    option.option_value === value || String(option.id) === value)?.option_text ?? value);
  return <small className="java-template-condition">{parent && labels.length ? <>
    Hiện khi chọn <strong>{labels.join(" hoặc ")}</strong> ở câu “{parent.question_text}”
  </> : "Có điều kiện hiển thị"}</small>;
}

export function TemplatePreview({ detail }: { detail: TemplateDetail }) {
  const sections = sorted(detail.sections);
  const questions = sections.flatMap(section => section.questions ?? []);
  return <div className="java-editor java-template-preview">
    {detail.description && <p>{detail.description}</p>}
    {questions.length ? <p className="java-form-meta">{sections.length} phần · {questions.length} câu hỏi</p> : <p className="java-empty">Mẫu chưa có câu hỏi.</p>}
    {sections.map(section => <details className="java-template-group" key={section.section_id}>
      <summary><strong>{section.title}</strong><span>{section.questions?.length ?? 0} câu</span></summary>
      <ol>{sorted(section.questions).map(question => <li key={question.question_id}>
        <div>{question.question_text}</div>
        <small>{inputTypes[question.type_question] ?? question.type_question}
          {question.unit && " · " + question.unit}{enabled(question.is_required) && " · Bắt buộc"}</small>
        {!!question.options?.length && <small>Lựa chọn: {sorted(question.options).map(option => option.option_text).join(" · ")}</small>}
        <ConditionLabel question={question} questions={questions} />
      </li>)}</ol>
    </details>)}
  </div>;
}

export function TemplateSections({ code, onChanged }: { code: string; onChanged?: () => void }) {
  const path = "/templates/" + encodeURIComponent(code) + "/sections";
  const data = useData(() => api<TemplateDetail>("/templates/" + encodeURIComponent(code)), [code]);
  const [preview, setPreview] = useState(false);
  const locked = data.data ? data.data.editable === false : false;
  return <div className="java-editor">
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> : <>
      <TemplateStatus detail={data.data} onSaved={() => { data.reload(); onChanged?.(); }} />
      <h4>Cấu trúc biểu mẫu</h4>
      {locked && <p className="java-practice-notice">{data.data.template_type === "PHAN_LOAI"
        ? "Bộ đã phát hành nên không sửa được câu hỏi. Muốn đổi câu hỏi, hãy bấm \u201cTạo mẫu mới\u201d rồi phát hành; bộ đang dùng sẽ tự ngừng."
        : "Mẫu đã phát hành nên không sửa được câu hỏi. Sao chép thành bản nháp mới để chỉnh tiếp."}</p>}
      {!locked && <div className="java-flow-actions" role="group" aria-label="Chế độ xem mẫu">
        <button type="button" className={`btn ${preview ? "secondary" : "primary"}`} aria-pressed={!preview} onClick={() => setPreview(false)}>Chỉnh cấu trúc</button>
        <button type="button" className={`btn ${preview ? "primary" : "secondary"}`} aria-pressed={preview} onClick={() => setPreview(true)}>Xem trước phiếu</button>
      </div>}
      {preview || locked ? <TemplatePreview detail={data.data} /> : <>
      {sorted(data.data.sections).map(section => {
        const sectionPath = path + "/" + encodeURIComponent(section.section_id);
        return <details className="java-template-group" key={section.section_id}>
          <summary><strong>{section.title}</strong><span>{section.questions?.length ?? 0} câu</span></summary>
          <details><summary>Sửa tên và thứ tự</summary><SectionForm path={sectionPath} section={section} onSaved={data.reload} /></details>
          {sorted(section.questions).map(question => <details key={question.question_id}>
            <summary>{question.question_text}</summary>
              <QuestionForm key={question.question_id + question.type_question}
                path={sectionPath + "/questions/" + encodeURIComponent(question.question_id)}
                question={question} onSaved={data.reload} />
              <ConditionForm path={sectionPath + "/questions/" + encodeURIComponent(question.question_id) + "/condition"}
                key={question.question_id + question.parent_question_id + question.show_if_answer}
                question={question} candidates={(data.data?.sections ?? []).flatMap(item => item.questions ?? [])} onSaved={data.reload} />
          </details>)}
          <details><summary>Thêm câu hỏi</summary><QuestionForm path={sectionPath + "/questions"} onSaved={data.reload} /></details>
        </details>;
      })}
      <details><summary>Thêm phần biểu mẫu</summary><SectionForm path={path} onSaved={data.reload} /></details>
      </>}
    </>}
  </div>;
}

function ConditionForm({ path, question, candidates, onSaved }: {
  path: string; question: TemplateQuestion; candidates: TemplateQuestion[]; onSaved: () => void;
}) {
  const [parent, setParent] = useState(question.parent_question_id ?? "");
  const [answers, setAnswers] = useState(() => conditionValues(question.show_if_answer));
  const options = candidates.find(item => item.question_id === parent)?.options ?? [];
  const action = useAction();
  return <form className="java-form" onSubmit={event => {
    event.preventDefault();
    void action.run(async () => {
      await send(path, "PATCH", { parent_question_id: parent || null, answers }); onSaved();
    });
  }}>
    <h5>Điều kiện hiển thị</h5>
    <label>Câu hỏi cha<select value={parent} onChange={event => { setParent(event.target.value); setAnswers([]); }}>
      <option value="">Luôn hiển thị</option>
      {candidates.filter(item => item.question_id !== question.question_id && item.options?.length).map(item =>
        <option key={item.question_id} value={item.question_id}>{item.question_text} ({item.question_id})</option>)}
    </select></label>
    {parent && <fieldset><legend>Hiện khi chọn một trong các đáp án</legend>{options.map(option =>
      <label className="java-flow-actions" key={option.option_value}>
        <input type="checkbox" checked={answers.includes(option.option_value)} onChange={event =>
          setAnswers(event.target.checked ? [...answers, option.option_value] : answers.filter(value => value !== option.option_value))} />
        {option.option_text}
      </label>)}</fieldset>}
    <div><button className="btn secondary" disabled={action.busy || !!parent && !answers.length}>Lưu điều kiện</button></div>
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
  </form>;
}

function EditorForm({ onSaved, path, edit, children, body, changeType }: {
  onSaved: () => void; path: string; edit: boolean; children: ReactNode; changeType?: boolean; body: (values: FormData) => unknown;
}) {
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void action.run(async () => {
      await send(changeType ? path + "/type" : path, changeType ? "PATCH" : edit ? "PUT" : "POST", body(new FormData(form)));
      if (!edit) form.reset();
      onSaved();
    });
  }
  return <div className="java-editor">
    <form onSubmit={submit} className="java-form">
      {children}
      <div className="java-flow-actions"><button className="btn primary" disabled={action.busy}>Lưu</button>
        {edit && <button type="button" className="btn secondary" onClick={() => setConfirm(!confirm)}>Xóa</button>}
        {confirm && <button type="button" className="btn secondary" disabled={action.busy} onClick={() => void action.run(async () => {
          await send(path, "DELETE"); setConfirm(false); onSaved();
        })}>Xác nhận xóa</button>}
      </div>
    </form>
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
  </div>;
}

function SectionForm({ path, section, onSaved }: { path: string; section?: TemplateSection; onSaved: () => void }) {
  return <EditorForm path={path} edit={!!section} onSaved={onSaved} body={values => Object.fromEntries(values)}>
    <label>Tiêu đề phần<input name="title" required maxLength={200} defaultValue={section?.title} /></label>
    <label>Mô tả<input name="description" maxLength={500} defaultValue={section?.description} /></label>
    <label>Thứ tự<input name="order" type="number" min="1" max="9999" required defaultValue={section?.order ?? "1"} /></label>
  </EditorForm>;
}

function QuestionForm({ path, question, onSaved }: { path: string; question?: TemplateQuestion; onSaved: () => void }) {
  const [type, setType] = useState(question?.type_question ?? "text");
  return <EditorForm path={path} edit={!!question} changeType={!!question && type !== question.type_question} onSaved={onSaved} body={values => {
    const record = Object.fromEntries(values);
    delete record.choices;
    return {
      ...record, is_required: values.has("is_required") ? "1" : "0",
      ...(choiceType(type) ? { options: String(values.get("choices") ?? "").split("\n").map(line => line.trim())
        .filter(Boolean).map((line, index) => {
          const separator = line.indexOf("|");
          const code = separator < 0 ? line : line.slice(0, separator);
          const text = separator < 0 ? line : line.slice(separator + 1);
          const prior = question?.options?.find(option => option.option_value === code.trim());
          return { option_value: code.trim(), option_text: text.trim(), order: String(index + 1),
            ...(prior?.id != null ? { id: prior.id } : {}) };
        }) } : {}),
    };
  }}>
    {!question && <label>Mã câu hỏi<input name="question_id" required pattern="[A-Z0-9_]{1,50}" title="Chữ in hoa, số hoặc dấu gạch dưới" /></label>}
    <label>Nội dung<input name="question_text" required maxLength={500} defaultValue={question?.question_text} /></label>
    <label>Kiểu trả lời<select name="type_question" value={type} onChange={event => setType(event.target.value)}>
      {Object.entries(inputTypes).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>
    <label>Thứ tự<input name="order" type="number" min="0" max="9999" required defaultValue={question?.order ?? "1"} /></label>
    {type === "number" && <label>Đơn vị<input name="unit" maxLength={50} defaultValue={question?.unit} /></label>}
    {choiceType(type) && <label>Lựa chọn (mỗi dòng một lựa chọn, dạng mã | nhãn)
      <textarea name="choices" required rows={4} defaultValue={sorted(question?.options).map(o => o.option_value + " | " + o.option_text).join("\n")} /></label>}
    <label className="java-flow-actions"><input type="checkbox" name="is_required" defaultChecked={enabled(question?.is_required)} /> Câu hỏi bắt buộc</label>
  </EditorForm>;
}

function TemplateStatus({ detail, onSaved }: { detail: TemplateDetail; onSaved: () => void }) {
  const action = useAction();
  const [confirmStop, setConfirmStop] = useState(false);
  const path = "/templates/" + encodeURIComponent(String(detail.id ?? detail.code_template));
  const owner = detail.owned !== false;
  const update = (body: unknown) => action.run(async () => { await send(path, "PUT", body); onSaved(); });
  return <div className="java-editor">
    {detail.author_name && <p className="java-form-meta">Tác giả: {detail.author_name}
      {detail.template_type === "BENH_AN" && " · " + (detail.sharing === "CONG_KHAI" ? "Công khai" : "Riêng tư")}</p>}
    {owner && <div className="java-flow-actions">
      {detail.status === "NHAP" && <button type="button" className="btn primary" disabled={action.busy}
        onClick={() => void update({ status: "DANG_DUNG" })}>Phát hành mẫu</button>}
      {detail.status === "DANG_DUNG" && !confirmStop && <button type="button" className="btn secondary" disabled={action.busy}
        onClick={() => setConfirmStop(true)}>Ngừng dùng</button>}
      {detail.template_type === "BENH_AN" && <button type="button" className="btn secondary" disabled={action.busy}
        onClick={() => void update({ sharing: detail.sharing === "CONG_KHAI" ? "RIENG_TU" : "CONG_KHAI" })}>
        {detail.sharing === "CONG_KHAI" ? "Chuyển về riêng tư" : "Chia sẻ công khai"}</button>}
    </div>}
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
  </div>;
}

/** Thư viện mẫu: bác sĩ quản lý mẫu bệnh án của mình, quản trị viên quản lý bộ câu hỏi sàng lọc. */
export function TemplateLibrary({ admin }: { admin: boolean }) {
  const data = useData(() => api<TemplateDetail[] | { items?: TemplateDetail[] }>("/templates/all?limit=100"), []);
  const rows = (Array.isArray(data.data) ? data.data : data.data?.items ?? [])
    .filter(row => admin ? row.template_type === "PHAN_LOAI" : row.template_type === "BENH_AN");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const action = useAction();
  const title = admin ? "Bộ câu hỏi sàng lọc" : "Mẫu bệnh án";
  return <section className="java-page">
    <div className="java-heading"><h1>{title}</h1>
      <button type="button" className="btn primary" onClick={() => setCreating(!creating)}>{creating ? "Đóng" : "Tạo mẫu mới"}</button></div>
    <p className="java-admin-guide">{admin
      ? "Chỉ một bộ câu hỏi sàng lọc được dùng tại một thời điểm. Phát hành bộ mới sẽ thay bộ cũ sau khi ngừng dùng bộ đang chạy."
      : "Mẫu mới ở trạng thái nháp. Thêm phần và câu hỏi, rồi phát hành để dùng khi tạo bệnh án. Mẫu công khai được bác sĩ khác xem và sao chép."}</p>
    {creating && <form className="java-form java-card" onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      void action.run(async () => {
        const created = await send<TemplateDetail>("/templates", "POST", values);
        setCreating(false); data.reload(); setOpen(String(created.id ?? created.code_template));
      });
    }}>
      <label>Mã mẫu<input name="code_template" required pattern="[A-Z0-9_]{1,50}" title="Chữ in hoa, số hoặc dấu gạch dưới" /></label>
      <label>Tên mẫu<input name="name" required maxLength={255} /></label>
      <label>Mô tả<textarea name="description" rows={2} maxLength={1000} /></label>
      {!admin && <label>Phạm vi<select name="sharing" defaultValue="RIENG_TU">
        <option value="RIENG_TU">Riêng tư</option><option value="CONG_KHAI">Công khai</option></select></label>}
      <div><button className="btn primary" disabled={action.busy}>Tạo mẫu</button></div>
      {action.error && <p role="alert" className="inline-error">{action.error}</p>}
    </form>}
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      !rows.length ? <p className="java-empty">Chưa có mẫu nào.</p> :
      rows.map(row => {
        const key = String(row.id ?? row.code_template);
        return <details className="java-card java-template-group" key={key} open={open === key}
          onToggle={event => event.currentTarget.open ? setOpen(key) : open === key && setOpen(null)}>
          <summary className="java-template-head">
            <span><strong>{row.name}</strong>
              <small>{row.code_template} · Phiên bản {row.version}
                {row.sharing === "CONG_KHAI" && " · Công khai"}{row.owned === false && row.author_name && " · " + row.author_name}</small></span>
            <span className="java-status" data-status={row.status}>{statusLabels[row.status ?? ""] ?? row.status}</span>
            <ChevronDown size={18} aria-hidden="true" /></summary>
          {open === key && <>
            {row.owned === false && !admin && <CopyTemplate id={key} onCopied={id => { data.reload(); setOpen(id); }} />}
            {row.owned !== false && row.template_type === "BENH_AN" && row.status !== "NHAP" &&
              <CopyTemplate id={key} onCopied={id => { data.reload(); setOpen(id); }} />}
            <TemplateSections code={key} onChanged={data.reload} />
          </>}
        </details>;
      })}
  </section>;
}

function CopyTemplate({ id, onCopied }: { id: string; onCopied: (id: string) => void }) {
  const action = useAction();
  return <div className="java-flow-actions">
    <button type="button" className="btn secondary" disabled={action.busy} onClick={() => void action.run(async () => {
      const copy = await send<TemplateDetail>("/templates/" + encodeURIComponent(id) + "/copy", "POST", {});
      onCopied(String(copy.id ?? copy.code_template));
    })}>Sao chép thành bản nháp mới</button>
    {action.error && <p role="alert" className="inline-error">{action.error}</p>}
  </div>;
}
