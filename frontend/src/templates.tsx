import { useRef, useState, type FormEvent } from "react";
import {
  Plus,
  FileText,
  ArrowRight,
  Copy,
  Trash2,
  GripVertical,
  ChevronDown,
  GitBranch,
  Save,
  ArrowLeft,
  Layers3,
} from "lucide-react";
import { api, send, type Row, type Page } from "./api";
import {
  useApp,
  useData,
  Loading,
  ErrorState,
  DeleteDialog,
  Empty,
  PageTitle,
  navigate,
} from "./ui";
const bool = (v: any) => v === true || v === "true";
function normalize(t: Row): Row {
  const sections = (t.sections || []).map((section: Row) => ({
    ...section,
    sort_order: Number(section.sort_order || 0),
    questions: (section.questions || []).map((question: Row) => ({
      ...question,
      sort_order: Number(question.sort_order || 0),
      is_required: bool(question.is_required),
      options: (question.options || []).map((option: Row) => ({
        ...option,
        sort_order: Number(option.sort_order || 0),
      })),
    })),
  }));
  return {
    ...t,
    is_active: bool(t.is_active),
    version: Number(t.version),
    sections,
  };
}

export function Templates() {
  const { system, writable } = useApp();
  const d = useData(
    () =>
      system.dynamic_forms === "true"
        ? api<Page>("/templates")
        : Promise.resolve(null),
    [system.dynamic_forms],
  );
  const [editing, setEditing] = useState<Row | null>(null),
    [deleting, setDeleting] = useState<Row | null>(null);
  if (editing)
    return (
      <TemplateEditor
        initial={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          d.reload();
        }}
      />
    );
  return (
    <>
      <PageTitle
        title="Mẫu phiếu khám"
        action={
          <button
            className="btn primary"
            disabled={!writable || system.dynamic_forms !== "true"}
            onClick={() => setEditing({})}
          >
            <Plus size={17} /> Tạo biểu mẫu
          </button>
        }
      />

      {system.dynamic_forms !== "true" ? (
        <section className="panel">
          <Empty
            title="Chưa cấu hình kho biểu mẫu"
          />
        </section>
      ) : d.loading ? (
        <Loading />
      ) : d.error ? (
        <ErrorState error={d.error} retry={d.reload} />
      ) : (
        <div className="template-grid">
          {d.data?.items.map((t) => (
            <article className="panel template-card" key={t.id}>
              <div className="template-top">
                <span className="template-icon">
                  <FileText size={25} />
                </span>
                <span
                  className={
                    "badge " + (t.is_active === "true" ? "completed" : "draft")
                  }
                >
                  {t.is_active === "true" ? "Đang sử dụng" : "Ngừng hiển thị"}
                </span>
              </div>
              <h2>{t.name}</h2>
              <p>{t.description || "Chưa có mô tả."}</p>
              <div className="template-meta">
                <span>{t.sections.length} phần</span>
                <span>
                  {t.sections.reduce(
                    (n: number, s: Row) => n + s.questions.length,
                    0,
                  )}{" "}
                  câu hỏi
                </span>
                <span>Phiên bản {t.version}</span>
              </div>
              <div className="template-actions">
                <button
                  className="text-link"
                  onClick={() => setEditing(normalize(t))}
                >
                  Mở biểu mẫu <ArrowRight size={15} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={"Tạo bản sao " + t.name}
                  disabled={!writable}
                  onClick={() => {
                    const copy = normalize(t);
                    delete copy.id;
                    copy.code_template += "_V" + (Number(t.version) + 1);
                    copy.name += " · phiên bản mới";
                    copy.version = Number(t.version) + 1;
                    setEditing(copy);
                  }}
                >
                  <Copy size={17} />
                </button>
                <button
                  className="icon-btn danger"
                  aria-label={"Xóa biểu mẫu " + t.name}
                  disabled={!writable}
                  onClick={() => setDeleting(t)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))}
          <button
            className="new-template"
            disabled={!writable}
            onClick={() => setEditing({})}
          >
            <Plus size={28} />
            <strong>Tạo biểu mẫu mới</strong>
            <span>Text, số, ngày và câu hỏi lựa chọn</span>
          </button>
        </div>
      )}
      {deleting && (
        <DeleteDialog
          endpoint={"/templates/" + deleting.id}
          label={deleting.name}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            d.reload();
          }}
        />
      )}
    </>
  );
}
function TemplateEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: Row;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify, writable } = useApp();
  const counter = useRef(Date.now());
  const id = () => String(++counter.current);
  const [t, setT] = useState<Row>(() =>
    initial.name
      ? normalize(initial)
      : {
          name: "",
          code_template: "",
          description: "",
          version: 1,
          is_active: true,
          sections: [
            {
              id: id(),
              name: "Thông tin khám",
              filled_by: "both",
              questions: [
                {
                  id: id(),
                  label: "",
                  type_question: "text",
                  is_required: false,
                  options: [],
                },
              ],
            },
          ],
        },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function patchSection(i: number, patch: Row) {
    setT((v) => ({
      ...v,
      sections: v.sections.map((s: Row, j: number) =>
        j === i ? { ...s, ...patch } : s,
      ),
    }));
  }
  function patchQuestion(i: number, j: number, patch: Row) {
    patchSection(i, {
      questions: t.sections[i].questions.map((q: Row, k: number) =>
        k === j ? { ...q, ...patch } : q,
      ),
    });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = {
        name: t.name,
        code_template: t.code_template,
        description: t.description,
        version: Number(t.version),
        is_active: !!t.is_active,
        sections: t.sections,
      };
      await send(
        "/templates" + (t.id ? "/" + t.id : ""),
        t.id ? "PUT" : "POST",
        payload,
      );
      notify("Đã lưu biểu mẫu tại workspace.");
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="back-link" onClick={onClose}>
        <ArrowLeft size={16} /> Danh sách biểu mẫu
      </button>
      <PageTitle
        title={t.id ? "Chỉnh sửa biểu mẫu" : "Tạo biểu mẫu mới"}
      />
      <form onSubmit={save} className="builder">
        <section className="panel panel-body">
          <div className="section-heading">
            <h2>Thông tin biểu mẫu</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={t.is_active}
                onChange={(e) =>
                  setT((v) => ({ ...v, is_active: e.target.checked }))
                }
              />{" "}
              Đang sử dụng
            </label>
          </div>
          <div className="form-grid">
            <label>
              <span>Tên biểu mẫu *</span>
              <input
                required
                value={t.name}
                onChange={(e) => setT((v) => ({ ...v, name: e.target.value }))}
                placeholder="Ví dụ: Phiếu tái khám"
              />
            </label>
            <label>
              <span>Mã biểu mẫu *</span>
              <input
                required
                value={t.code_template}
                onChange={(e) =>
                  setT((v) => ({ ...v, code_template: e.target.value }))
                }
                placeholder="TMPL_FOLLOWUP"
              />
            </label>
            <label className="full">
              <span>Mô tả</span>
              <textarea
                rows={2}
                value={t.description}
                onChange={(e) =>
                  setT((v) => ({ ...v, description: e.target.value }))
                }
              />
            </label>
          </div>
        </section>
        {t.sections.map((sec: Row, i: number) => (
          <section className="panel builder-section" key={sec.id}>
            <div className="builder-section-title">
              <span className="number-chip">{i + 1}</span>
              <input
                aria-label={"Tên phần " + (i + 1)}
                required
                value={sec.name}
                onChange={(e) => patchSection(i, { name: e.target.value })}
              />
              <select
                aria-label="Người điền phần"
                value={sec.filled_by}
                onChange={(e) => patchSection(i, { filled_by: e.target.value })}
              >
                <option value="both">Bác sĩ & bệnh nhân</option>
                <option value="doctor">Bác sĩ điền</option>
                <option value="patient">Bệnh nhân điền</option>
              </select>
              <button
                type="button"
                className="icon-btn danger"
                aria-label={"Xóa phần " + (i + 1)}
                onClick={() =>
                  setT((v) => ({
                    ...v,
                    sections: v.sections.filter((_: Row, j: number) => i !== j),
                  }))
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
            <div className="builder-questions">
              {sec.questions.map((q: Row, j: number) => (
                <article className="question-card" key={q.id}>
                  <div className="question-top">
                    <GripVertical size={17} />
                    <span>Câu {j + 1}</span>
                    <label>
                      <input
                        type="checkbox"
                        checked={q.is_required}
                        onChange={(e) =>
                          patchQuestion(i, j, { is_required: e.target.checked })
                        }
                      />{" "}
                      Bắt buộc
                    </label>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={"Xóa câu " + (j + 1)}
                      onClick={() =>
                        patchSection(i, {
                          questions: sec.questions.filter(
                            (_: Row, k: number) => j !== k,
                          ),
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="question-inputs">
                    <input
                      aria-label={"Nội dung câu " + (j + 1)}
                      required
                      value={q.label}
                      onChange={(e) =>
                        patchQuestion(i, j, { label: e.target.value })
                      }
                      placeholder="Nhập nội dung câu hỏi…"
                    />
                    <select
                      aria-label="Loại câu hỏi"
                      value={q.type_question}
                      onChange={(e) =>
                        patchQuestion(i, j, {
                          type_question: e.target.value,
                          options: ["radio", "checkbox"].includes(
                            e.target.value,
                          )
                            ? q.options.length
                              ? q.options
                              : [{ label: "Lựa chọn 1", value: "option_1" }]
                            : [],
                        })
                      }
                    >
                      <option value="text">Văn bản</option>
                      <option value="number">Số</option>
                      <option value="date">Ngày</option>
                      <option value="radio">Chọn một</option>
                      <option value="checkbox">Chọn nhiều</option>
                    </select>
                  </div>
                  {["radio", "checkbox"].includes(q.type_question) && (
                    <div className="option-editor">
                      {q.options.map((o: Row, k: number) => (
                        <div key={k}>
                          <span
                            className={"option-bullet " + q.type_question}
                          />
                          <input
                            required
                            aria-label="Nhãn lựa chọn"
                            value={o.label}
                            placeholder="Nhãn hiển thị"
                            onChange={(e) =>
                              patchQuestion(i, j, {
                                options: q.options.map((v: Row, l: number) =>
                                  k === l ? { ...v, label: e.target.value } : v,
                                ),
                              })
                            }
                          />
                          <input
                            required
                            aria-label="Giá trị lựa chọn"
                            value={o.value}
                            placeholder="Giá trị"
                            onChange={(e) =>
                              patchQuestion(i, j, {
                                options: q.options.map((v: Row, l: number) =>
                                  k === l ? { ...v, value: e.target.value } : v,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label="Bỏ lựa chọn"
                            onClick={() =>
                              patchQuestion(i, j, {
                                options: q.options.filter(
                                  (_: Row, l: number) => k !== l,
                                ),
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="text-link"
                        onClick={() =>
                          patchQuestion(i, j, {
                            options: [
                              ...q.options,
                              {
                                label: "Lựa chọn " + (q.options.length + 1),
                                value: "option_" + (q.options.length + 1),
                              },
                            ],
                          })
                        }
                      >
                        <Plus size={14} /> Thêm lựa chọn
                      </button>
                    </div>
                  )}
                  {j > 0 && (
                    <div className="condition-editor">
                      <GitBranch size={15} />
                      <span>Hiển thị khi</span>
                      <select
                        aria-label="Câu hỏi cha"
                        value={q.parent_question_id || ""}
                        onChange={(e) =>
                          patchQuestion(i, j, {
                            parent_question_id: e.target.value || undefined,
                            show_if_answer: e.target.value ? "" : undefined,
                          })
                        }
                      >
                        <option value="">Luôn hiển thị</option>
                        {sec.questions.slice(0, j).map((p: Row) => (
                          <option key={p.id} value={p.id}>
                            {p.label || "Câu chưa đặt tên"}
                          </option>
                        ))}
                      </select>
                      {q.parent_question_id && (
                        <input
                          required
                          aria-label="Đáp án điều kiện"
                          placeholder="Giá trị đáp án khớp"
                          value={q.show_if_answer || ""}
                          onChange={(e) =>
                            patchQuestion(i, j, {
                              show_if_answer: e.target.value,
                            })
                          }
                        />
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
            <button
              type="button"
              className="add-question"
              onClick={() =>
                patchSection(i, {
                  questions: [
                    ...sec.questions,
                    {
                      id: id(),
                      label: "",
                      type_question: "text",
                      is_required: false,
                      options: [],
                    },
                  ],
                })
              }
            >
              <Plus size={16} /> Thêm câu hỏi
            </button>
          </section>
        ))}
        <button
          type="button"
          className="btn secondary"
          onClick={() =>
            setT((v) => ({
              ...v,
              sections: [
                ...v.sections,
                {
                  id: id(),
                  name: "Phần mới",
                  filled_by: "both",
                  questions: [],
                },
              ],
            }))
          }
        >
          <Layers3 size={17} /> Thêm phần nội dung
        </button>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="builder-footer">
          <p>
            {t.sections.length} phần ·{" "}
            {t.sections.reduce(
              (n: number, s: Row) => n + s.questions.length,
              0,
            )}{" "}
            câu hỏi
          </p>
          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={onClose}>
              Hủy
            </button>
            <button className="btn primary" disabled={!writable || busy}>
              <Save size={17} />
              {busy ? "Đang lưu…" : "Lưu biểu mẫu"}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
