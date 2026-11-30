import { useState, type FormEvent, type ReactNode } from "react";
import { api, send } from "./api";
import { useAction } from "./javaCommon";
import { ErrorState, Loading, useData } from "./ui";

export type Option = { option_text: string; option_value: string; order?: string; id?: string | number };
export type TemplateQuestion = {
  question_id: string; question_text: string; order: string; type_question: string;
  answer_question_id?: string | number;
  options?: Option[]; is_required?: string | boolean; allow_image?: string | boolean;
  help_text?: string; placeholder?: string; parent_question_id?: string; show_if_answer?: string;
};
export type TemplateSection = { section_id: string; title: string; order: string;
  filled_by?: string; is_required?: string | boolean; questions?: TemplateQuestion[] };
export type TemplateDetail = { name: string; code_template: string; in_use?: boolean; sections?: TemplateSection[];
  description?: string; version?: string; is_active?: string | number | boolean; record_type?: string };
export const enabled = (value: unknown) => value === true || value === "1" || value === "true" || value === 1;
export const sorted = <T extends { order?: string },>(rows?: T[]) =>
  [...(rows ?? [])].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
const inputTypes: Record<string, string> = {
  text: "Văn bản ngắn", textarea: "Văn bản dài", number: "Số", date: "Ngày",
  radio: "Chọn một", select: "Danh sách thả xuống", checkbox: "Chọn nhiều",
};
const choiceType = (value: string) => ["select", "radio", "checkbox"].includes(value);
export const sectionOwner = (owner?: string) =>
  owner === "patient" ? "Bệnh nhân điền" : owner === "doctor" ? "Bác sĩ điền" : "Bệnh nhân và bác sĩ cùng điền";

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
    {questions.length ? <p className="java-form-meta">{sections.length} phần · {questions.length} câu hỏi
      {detail.version && " · Phiên bản " + detail.version}</p> : <p className="java-empty">Mẫu chưa có câu hỏi.</p>}
    {sections.map(section => <details className="java-template-group" key={section.section_id}>
      <summary><strong>{section.title}</strong><span>{sectionOwner(section.filled_by)} · {section.questions?.length ?? 0} câu</span></summary>
      <ol>{sorted(section.questions).map(question => <li key={question.question_id}>
        <div>{question.question_text}</div>
        <small>{inputTypes[question.type_question] ?? question.type_question}
          {enabled(question.is_required) && " · Bắt buộc"}{enabled(question.allow_image) && " · Có thể gắn ảnh"}</small>
        {question.help_text && <small>{question.help_text}</small>}
        {!!question.options?.length && <small>Lựa chọn: {sorted(question.options).map(option => option.option_text).join(" · ")}</small>}
        <ConditionLabel question={question} questions={questions} />
      </li>)}</ol>
    </details>)}
  </div>;
}

export function TemplateSections({ code }: { code: string }) {
  const path = "/templates/" + encodeURIComponent(code) + "/sections";
  const data = useData(() => api<TemplateDetail>("/templates/" + encodeURIComponent(code)), [code]);
  const [preview, setPreview] = useState(false);
  return <div className="java-editor">
    <h4>Cấu trúc biểu mẫu</h4>
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> : <>
      {data.data.in_use && <p className="java-practice-notice">Mẫu đang được dùng trong bệnh án. Tạo mã mẫu mới để chỉnh cấu trúc cho các lượt khám sau.</p>}
      {!data.data.in_use && <div className="java-flow-actions" role="group" aria-label="Chế độ xem mẫu">
        <button type="button" className={`btn ${preview ? "secondary" : "primary"}`} aria-pressed={!preview} onClick={() => setPreview(false)}>Chỉnh cấu trúc</button>
        <button type="button" className={`btn ${preview ? "primary" : "secondary"}`} aria-pressed={preview} onClick={() => setPreview(true)}>Xem trước phiếu</button>
      </div>}
      {preview || data.data.in_use ? <TemplatePreview detail={data.data} /> : <>
      {sorted(data.data.sections).map(section => {
        const sectionPath = path + "/" + encodeURIComponent(section.section_id);
        return <details className="java-template-group" key={section.section_id}>
          <summary><strong>{section.title}</strong><span>{sectionOwner(section.filled_by)} · {section.questions?.length ?? 0} câu</span></summary>
          <details><summary>Sửa tên, thứ tự và người điền</summary><SectionForm path={sectionPath} section={section} onSaved={data.reload} /></details>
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
  return <EditorForm path={path} edit={!!section} onSaved={onSaved} body={values => ({
    ...Object.fromEntries(values), is_required: values.has("is_required") ? "1" : "0",
  })}>
    <label>Tiêu đề phần<input name="title" required maxLength={200} defaultValue={section?.title} /></label>
    <label>Thứ tự<input name="order" type="number" min="0" max="9999" required defaultValue={section?.order ?? "1"} /></label>
    <label>Người điền<select name="filled_by" defaultValue={section?.filled_by ?? "patdoc"}>
      <option value="patient">Bệnh nhân</option><option value="doctor">Bác sĩ</option><option value="patdoc">Bệnh nhân và bác sĩ</option>
    </select></label>
    <label className="java-flow-actions"><input type="checkbox" name="is_required" defaultChecked={enabled(section?.is_required)} /> Phần bắt buộc</label>
  </EditorForm>;
}

function QuestionForm({ path, question, onSaved }: { path: string; question?: TemplateQuestion; onSaved: () => void }) {
  const [type, setType] = useState(question?.type_question ?? "text");
  return <EditorForm path={path} edit={!!question} changeType={!!question && type !== question.type_question} onSaved={onSaved} body={values => {
    const record = Object.fromEntries(values);
    delete record.choices;
    return {
      ...record, is_required: values.has("is_required") ? "1" : "0",
      allow_image: values.has("allow_image") ? "1" : "0",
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
    {!question && <label>Mã câu hỏi<input name="question_id" required pattern="[A-Z][A-Z0-9_]{1,48}" /></label>}
    <label>Nội dung<input name="question_text" required maxLength={500} defaultValue={question?.question_text} /></label>
    <label>Kiểu trả lời<select name="type_question" value={type} onChange={event => setType(event.target.value)}>
      {Object.entries(inputTypes).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>
    <label>Thứ tự<input name="order" type="number" min="0" max="9999" required defaultValue={question?.order ?? "1"} /></label>
    <label>Hướng dẫn trả lời<input name="help_text" defaultValue={question?.help_text} /></label>
    {choiceType(type) && <label>Lựa chọn (mỗi dòng một lựa chọn, dạng mã | nhãn)
      <textarea name="choices" required rows={4} defaultValue={sorted(question?.options).map(o => o.option_value + " | " + o.option_text).join("\n")} /></label>}
    <label className="java-flow-actions"><input type="checkbox" name="is_required" defaultChecked={enabled(question?.is_required)} /> Câu hỏi bắt buộc</label>
    <label className="java-flow-actions"><input type="checkbox" name="allow_image" defaultChecked={enabled(question?.allow_image)} /> Cho phép gắn ảnh</label>
  </EditorForm>;
}
