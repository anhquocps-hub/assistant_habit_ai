"use client";
import { ClipboardPaste } from "lucide-react";
import { useState } from "react";
import { useFeedback } from "@/components/ui/feedback";
import { webCopy } from "@/copy/web";
import { parseTaskList, type ParsedTask } from "@/lib/task-list-parser";

const t = webCopy.importBox;
const PREVIEW_COUNT = 8;

export type ImportMode = "append" | "replace";

/** "Dán danh sách có sẵn" box (giaidoan3.md A2). Everything stays in the browser until saved. */
export function ImportBox({
  defaultMinutes,
  doneCount,
  onApply,
}: {
  defaultMinutes: number;
  /** Done tasks in the current list: replacing them asks for confirmation. */
  doneCount: number;
  onApply: (tasks: (ParsedTask & { minutes: number })[], mode: ImportMode) => void;
}) {
  const { toast, confirm } = useFeedback();
  const [text, setText] = useState("");
  const [fallback, setFallback] = useState(defaultMinutes);
  const [draft, setDraft] = useState<{ tasks: ParsedTask[]; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = () => {
    const r = parseTaskList(text);
    if (r.tasks.length === 0) {
      setDraft(null);
      setError(t.empty);
      return;
    }
    setError(null);
    setDraft(r);
  };

  const apply = async (mode: ImportMode) => {
    if (!draft) return;
    if (mode === "replace" && doneCount > 0) {
      const ok = await confirm({
        title: t.replaceTitle,
        body: t.replaceBody(doneCount),
        confirmLabel: t.replaceOk,
        cancelLabel: webCopy.confirm.keep,
        danger: true,
      });
      if (!ok) return;
    }
    const minutes = Math.min(600, Math.max(5, Math.round(fallback) || 50));
    onApply(
      draft.tasks.map((x) => ({ ...x, minutes: x.minutes ?? minutes })),
      mode,
    );
    toast(t.imported(draft.tasks.length));
    setDraft(null);
    setText("");
  };

  return (
    <div className="imp">
      <b>
        <ClipboardPaste size={16} strokeWidth={2.4} aria-hidden="true" /> {t.title}
      </b>
      <p className="hint">{t.hint}</p>
      <textarea
        rows={4}
        aria-label={t.title}
        placeholder={t.placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
      />
      <div className="btnrow">
        <label className="mm" title={t.defaultMinutes}>
          <input
            type="number"
            min={5}
            max={600}
            step={5}
            aria-label={t.defaultMinutes}
            value={fallback || ""}
            onChange={(e) => setFallback(Math.round(Number(e.target.value)) || 0)}
          />
          <em>{webCopy.tasks.minutes}</em>
        </label>
        <span className="hint">{t.defaultMinutes}</span>
        <span className="grow" />
        <button className="btn small" type="button" disabled={!text.trim()} onClick={read}>
          {t.read}
        </button>
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}

      {draft && (
        <div className="draft" role="region" aria-label={t.title}>
          <b>{t.readCount(draft.tasks.length)}</b>
          <ol>
            {draft.tasks.slice(0, PREVIEW_COUNT).map((x, i) => (
              <li key={i}>
                {x.title}{" "}
                <span className="hint">
                  · {x.minutes ?? fallback} {webCopy.tasks.minutes}
                  {x.minutes == null && ` (${t.usesDefault})`}
                  {x.done && ` · ${t.doneTag}`}
                </span>
              </li>
            ))}
          </ol>
          {draft.tasks.length > PREVIEW_COUNT && (
            <p className="hint">{t.more(draft.tasks.length - PREVIEW_COUNT)}</p>
          )}
          {draft.skipped > 0 && <p className="hint">{t.skipped(draft.skipped)}</p>}
          <div className="btnrow">
            <button className="btn small primary" type="button" onClick={() => apply("append")}>
              {t.append}
            </button>
            <button className="btn small" type="button" onClick={() => apply("replace")}>
              {t.replace}
            </button>
            <button className="btn small ghost" type="button" onClick={() => setDraft(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
