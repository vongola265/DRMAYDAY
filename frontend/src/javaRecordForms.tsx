import { useState } from "react";
import { api, send } from "./api";
import { useAction, type Key } from "./javaCommon";
import { ImageForm, ProtectedImage, RemoveButton, linkUploaded, uploadAttachment } from "./javaLesions";
import { conditionValues, enabled, sectionOwner, sorted, type TemplateDetail, type TemplateQuestion, type TemplateSection } from "./javaTemplates";
import { ErrorState, Loading, useData } from "./ui";

type ScreeningQuestion = { question_code: string; question_text: string; is_required: boolean;
  options: { label: string; value: string }[]; display_order: number };
export type ScreeningResult = { classify_id: Key; classified_type: string; classification_note: string; recommended_template_code?: string };
export function ScreeningForm({ patientId, onResult }: { patientId?: Key; onResult: (result: ScreeningResult) => void }) {
  const data = useData(() => api<ScreeningQuestion[]>("/medical-records/classify-questions"), []);
  const action = useAction();
  return <section className="java-editor">
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      <form className="java-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void action.run(async () => {
          const result = await send<ScreeningResult>("/medical-records/classify", "POST", {
            ...(patientId ? { patient_id: Number(patientId) } : {}),
            answers: Array.from(fields, ([question_code, value]) => ({ question_code, answer_value: String(value) }))
              .filter(answer => answer.answer_value),
          });
          onResult(result);
        });
      }}>
        {[...data.data].sort((a, b) => a.display_order - b.display_order).map(question =>
          <label key={question.question_code}>{question.question_text}
            <select name={question.question_code} required={question.is_required}>
              <option value="">Chọn câu trả lời</option>
              {question.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>)}
        <div><button className="btn primary" disabled={action.busy}>Lưu kết quả sàng lọc</button></div>
        {action.error && <p className="inline-error" role="alert">{action.error}</p>}
      </form>}
  </section>;
}

type Answer = { answer_id: Key; question_id: Key; answer_text?: string; question_option_id?: Key;
  answer_value?: { values?: string[] } };
type AnswerImage = { answer_image_id: Key; attachment_id: Key };
type Question = TemplateQuestion & { answer_question_id?: Key; options?: (NonNullable<TemplateQuestion["options"]>[number] & { id?: Key })[] };
const storageId = (question: Question) => String(question.answer_question_id ?? question.question_id);
function answerValues(answer?: Answer) {
  return answer?.answer_value?.values ?? (answer?.question_option_id != null ? [String(answer.question_option_id)] :
    answer?.answer_text ? [answer.answer_text] : []);
}
function isVisible(question: Question, selected: Record<string, string[]>, questions: Question[], visited = new Set<string>()): boolean {
  if (!question.parent_question_id || !question.show_if_answer) return true;
  const parentId = String(question.parent_question_id);
  const parent = questions.find(q => String(q.question_id) === parentId || storageId(q) === parentId);
  if (!parent || visited.has(parentId)) return false;
  visited.add(parentId);
  if (!isVisible(parent, selected, questions, visited)) return false;
  const values = selected[storageId(parent)] ?? [];
  const normalized = [...values, ...(parent.options ?? [])
    .filter(o => values.includes(String(o.id ?? o.option_value)))
    .map(o => o.option_value)];
  return conditionValues(question.show_if_answer).some(value => normalized.includes(value));
}
export function RecordAnswers({ record, template, patient, editable, onExam }: {
  record: Key; template?: string; patient: boolean; editable: boolean; onExam: () => void;
}) {
  const path = "/medical_records/" + record + "/answers";
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [savedAnswers, setSavedAnswers] = useState<Answer[]>([]);
  const data = useData(async () => {
    if (!template) return null;
    const [detail, answers] = await Promise.all([
      api<TemplateDetail>("/templates/" + encodeURIComponent(template)), api<Answer[]>(path),
    ]);
    return { detail, answers };
  }, [record, template]);
  if (!template) return <p className="java-empty">Bệnh án này chưa có biểu mẫu.</p>;
  if (data.error) return <ErrorState error={data.error} retry={data.reload} />;
  if (!data.data) return <Loading />;
  const { detail, answers } = data.data;
  const sections = sorted(detail.sections);
  const questions = sections.flatMap(section => sorted(section.questions)) as Question[];
  const existing = new Map([...answers, ...savedAnswers].map(answer => [String(answer.question_id), answer]));
  const selected = Object.fromEntries(questions.map(q => [storageId(q), draft[storageId(q)] ?? answerValues(existing.get(storageId(q)))]));
  return <section className="java-editor java-record-answers">
    <header className="java-answers-header">
      <div><p className="java-form-meta">BA-{record}{detail.version && " · Phiên bản " + detail.version}</p>
        <h3>{detail.name}</h3>{detail.description && <p>{detail.description}</p>}</div>
      {!patient && <button type="button" className="btn secondary" onClick={onExam}>Mở khám lâm sàng</button>}
    </header>
    {!sections.length ? <p className="java-empty">Mẫu của bệnh án này chưa có câu hỏi. Xem nội dung đã ghi ở mục Khám lâm sàng.</p> :
      <nav className="java-answers-nav" aria-label="Các phần trong phiếu khám">
        {sections.map(section => <a key={section.section_id} href={"#answers-" + section.section_id}>{section.title}</a>)}
      </nav>}
    {sections.map(section => <AnswerSection key={section.section_id} section={section} path={path} record={record}
      existing={existing} allQuestions={questions} selected={selected} draft={draft} setDraft={setDraft}
      onSaved={changes => setSavedAnswers(previous => [...previous.filter(answer =>
        !changes.some(change => String(change.question_id) === String(answer.question_id))), ...changes])} patient={patient}
      editable={editable && (section.filled_by === "patdoc" || !section.filled_by || section.filled_by === (patient ? "patient" : "doctor"))} />)}
  </section>;
}
const hasAnswer = (values: string[]) => values.some(value => String(value).trim());

function AnswerSection({ section, path, record, allQuestions, selected, draft, setDraft, existing, editable, patient, onSaved }: {
  section: TemplateSection; path: string; record: Key; allQuestions: Question[]; existing: Map<string, Answer>;
  selected: Record<string, string[]>; draft: Record<string, string[]>;
  setDraft: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  editable: boolean; patient: boolean; onSaved: (answers: Answer[]) => void;
}) {
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const visible = (sorted(section.questions) as Question[]).filter(q => isVisible(q, selected, allQuestions));
  const writable = visible.filter(q => editable && /^\d+$/.test(storageId(q)));
  const changes = writable.filter(q => draft[storageId(q)] !== undefined);
  const answered = visible.filter(q => hasAnswer(answerValues(existing.get(storageId(q))))).length;
  return <section className="java-card java-answer-section" id={"answers-" + section.section_id}>
    <header className="java-answers-section-header"><div><h4>{section.title}</h4>
      <p className="java-form-meta">{sectionOwner(section.filled_by)}</p></div>
      <span className="java-answer-progress">{answered}/{visible.length} đã trả lời</span></header>
    <form className="java-form" onSubmit={event => {
      event.preventDefault();
      setSaved(false);
      void action.run(async () => {
        const missing = writable.find(q => enabled(q.is_required) && !hasAnswer(selected[storageId(q)]));
        if (missing) throw new Error("Cần trả lời câu hỏi " + missing.question_text);
        const body = changes.map(question => {
          const key = storageId(question);
          const values = selected[key];
          const useOption = ["radio", "select"].includes(question.type_question) && /^\d+$/.test(values[0] ?? "");
          return {
            question_id: key,
            ...(question.type_question === "checkbox" ? { answer_value: { values } } :
              useOption ? { question_option_id: Number(values[0]) } : { answer_text: values[0] ?? "" }),
          };
        });
        if (!body.length) return;
        const result = await send<{ answers: Answer[] }>(path, "PUT", { answers: body });
        const returned = new Map(result.answers.map(answer => [String(answer.question_id), answer]));
        onSaved(body.map(answer => ({ ...answer, answer_id: returned.get(answer.question_id)!.answer_id })));
        setDraft(previous => {
          const next = { ...previous };
          changes.forEach(question => {
            const key = storageId(question);
            if (next[key] === draft[key]) delete next[key];
          });
          return next;
        });
        setSaved(true);
      });
    }}>
      {visible.map(question => {
        const key = storageId(question), values = selected[key];
        const change = (next: string[]) => { setDraft(previous => ({ ...previous, [key]: next })); setSaved(false); };
        const required = enabled(question.is_required);
        const capabilities = editable && /^\d+$/.test(key);
        const options = sorted(question.options) as NonNullable<Question["options"]>;
        const label = (entry: string) => options.find(o => String(o.id ?? o.option_value) === entry)?.option_text ?? entry;
        const name = question.question_text + (required && capabilities ? " *" : "");
        return <div className="java-answer-field" key={key}>
          {!capabilities ? <dl className="java-answer-readonly"><dt>{name}</dt>
            <dd>{values.length ? values.map(label).join(", ") : "Chưa trả lời"}</dd>
          </dl> : ["radio", "checkbox"].includes(question.type_question) ? <fieldset className="java-answer-options">
            <legend>{name}</legend>
            {options.map(option => {
              const value = String(option.id ?? option.option_value);
              const single = question.type_question === "radio";
              return <label key={option.option_value} className="java-answer-option">
                <input type={single ? "radio" : "checkbox"} name={"question-" + key} value={value}
                  checked={values.includes(value)} required={single && required} onChange={event =>
                    change(single ? [value] : event.target.checked ? [...values, value] : values.filter(selected => selected !== value))
                  } />{option.option_text}
              </label>;
            })}
          </fieldset> : <label>{name}
            {question.type_question === "textarea" ? <textarea value={values[0] ?? ""} required={required} maxLength={2000}
              rows={3} placeholder={question.placeholder} onChange={e => change([e.target.value])} /> :
              question.type_question === "select" ? <select value={values[0] ?? ""} required={required}
                onChange={event => change([event.target.value])}>
                <option value="">Chọn câu trả lời</option>
                {options.map(o => <option key={o.option_value} value={o.id ?? o.option_value}>{o.option_text}</option>)}
              </select> : <input value={values[0] ?? ""} required={required} maxLength={2000} placeholder={question.placeholder}
                type={["number", "date"].includes(question.type_question) ? question.type_question : "text"}
                onChange={e => change([e.target.value])} />}
          </label>}
          {question.help_text && <small>{question.help_text}</small>}
          {capabilities && patient && enabled(question.allow_image) && !existing.has(key) &&
            <small>Lưu mô tả của bạn để mở mục đính kèm ảnh.</small>}
        </div>;
      })}
      {!visible.length && <p className="java-empty">Chưa có câu hỏi hiển thị trong phần này.</p>}
      {!!writable.length && <div className="java-answer-actions">
        <button className="btn primary" disabled={action.busy || !changes.length}>{action.busy ? "Đang lưu…" : "Lưu phần này"}</button>
        {!!changes.length && <small>Có thay đổi chưa lưu</small>}
      </div>}
      {action.error && <p className="inline-error" role="alert">{action.error}</p>}
      {saved && <p role="status">Đã lưu câu trả lời.</p>}
    </form>
    {visible.filter(question => enabled(question.allow_image) && existing.has(storageId(question))).map(question =>
      <details key={storageId(question)}><summary>Ảnh của câu hỏi {question.question_text}</summary>
        <AnswerImages answer={existing.get(storageId(question))!.answer_id} record={record} editable={editable && patient} />
      </details>)}
  </section>;
}
function AnswerImages({ answer, record, editable }: { answer: Key; record: Key; editable: boolean }) {
  const path = "/answer-images";
  const data = useData(() => api<AnswerImage[]>(path + "/" + answer), [answer]);
  return <div className="java-editor">
    {data.error ? <ErrorState error={data.error} retry={data.reload} /> : !data.data ? <Loading /> :
      <div className="java-gallery">{data.data.map(image => <article key={image.answer_image_id}>
        <ProtectedImage id={image.attachment_id} label="Ảnh đính kèm câu trả lời" />
        {editable && <RemoveButton path={path + "/" + image.answer_image_id} label="Gỡ ảnh khỏi câu trả lời" onSaved={data.reload} />}
      </article>)}</div>}
    {editable && <ImageForm label="Gắn ảnh vào câu trả lời" onUpload={async file => {
      const image = await uploadAttachment(file, record);
      await linkUploaded(image.attachment_id, () => send(path, "POST", { answer_id: answer, attachment_id: image.attachment_id }));
      data.reload();
    }} />}
  </div>;
}
