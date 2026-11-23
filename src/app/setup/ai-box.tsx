"use client";
import { Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { useFeedback } from "@/components/ui/feedback";
import { errorText, webCopy } from "@/copy/web";
import type { Proposal } from "@/ai/propose";
import { generateRoadmapAction } from "./ai-actions";
import type { ImportMode } from "./import-box";

const t = webCopy.aiBox;

/** "Tạo lộ trình bằng AI" (giaidoan3.md B3): note → wait → proposal → append / replace / discard. */
export function AiBox({
  hasKey,
  hasTasks,
  doneCount,
  onGoToKeys,
  saveGoal,
  onApply,
}: {
  hasKey: boolean;
  hasTasks: boolean;
  doneCount: number;
  onGoToKeys: () => void;
  /** Saves step 2 and returns this goal's id (the server reads the goal from the DB). */
  saveGoal: () => Promise<{ goalId: string | null; error: string | null }>;
  onApply: (tasks: { title: string; minutes: number }[], mode: ImportMode) => void;
}) {
  const { toast, confirm } = useFeedback();
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  // Each run gets a ticket; "Hủy" (or a newer run) makes older results be ignored.
  const ticket = useRef(0);

  const run = async () => {
    if (loading) return;
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    setProposal(null);
    try {
      const saved = await saveGoal();
      if (mine !== ticket.current) return;
      if (saved.error || !saved.goalId) {
        setError(errorText(saved.error ?? "goal_not_found"));
        return;
      }
      const r = await generateRoadmapAction({ goalId: saved.goalId, note: note.trim() || null });
      if (mine !== ticket.current) return;
      if (r.ok) setProposal(r.data);
      else {
        setError(errorText(r.error));
        toast(errorText(r.error), "error");
      }
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  };

  const cancel = () => {
    ticket.current++;
    setLoading(false);
  };

  const apply = async (mode: ImportMode) => {
    if (!proposal) return;
    if (mode === "replace" && doneCount > 0) {
      const ok = await confirm({
        title: webCopy.importBox.replaceTitle,
        body: webCopy.importBox.replaceBody(doneCount),
        confirmLabel: webCopy.importBox.replaceOk,
        cancelLabel: webCopy.confirm.keep,
        danger: true,
      });
      if (!ok) return;
    }
    onApply(proposal.tasks, mode);
    toast(t.accepted(proposal.tasks.length));
    setProposal(null);
  };

  const weeks = proposal ? [...new Set(proposal.tasks.map((x) => x.week))].sort() : [];
  const f = proposal?.feasibility;

  return (
    <div className="imp ai">
      <b>
        <Sparkles size={16} strokeWidth={2.4} aria-hidden="true" /> {t.title}
      </b>
      <p className="hint">{t.hint}</p>

      {!hasKey ? (
        <div className="btnrow">
          <button className="btn small" type="button" onClick={onGoToKeys}>
            {t.noKey}
          </button>
        </div>
      ) : (
        <>
          <textarea
            rows={2}
            aria-label={t.note}
            placeholder={t.notePh}
            value={note}
            maxLength={1000}
            disabled={loading}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="btnrow">
            <button className="btn small primary" type="button" disabled={loading} onClick={run}>
              <Sparkles size={15} strokeWidth={2.4} aria-hidden="true" style={{ marginRight: 6 }} />
              {hasTasks ? t.generateMore : t.generate}
            </button>
            {loading && (
              <button className="btn small ghost" type="button" onClick={cancel}>
                {t.cancel}
              </button>
            )}
            <span className="hint">{t.cost}</span>
          </div>
        </>
      )}

      {loading && (
        <div className="ai-wait" role="status">
          <span className="typing" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {t.loading}
        </div>
      )}
      {error && !loading && (
        <p className="err" role="alert">
          {error}
        </p>
      )}

      {proposal && f && (
        <div className="draft" role="region" aria-label={t.title}>
          <b>{t.resultTitle(proposal.tasks.length)}</b>
          <p className="hint">{t.weekly(proposal.weeklyMinutes)}</p>
          {f.status === "tight" && (
            <div className="tip warn">
              <span>{t.tight(t.hours(f.requiredMinutes), t.hours(f.capacityMinutes))}</span>
            </div>
          )}
          {f.status === "insufficient" && (
            <div className="tip warn">
              <span>{t.insufficient(t.hours(f.requiredMinutes), t.hours(f.capacityMinutes))}</span>
            </div>
          )}
          {f.status === "deadline_passed" && (
            <div className="tip warn">
              <span>{t.deadlinePassed}</span>
            </div>
          )}

          {weeks.map((w) => (
            <div key={w}>
              <h4>{t.week(w)}</h4>
              <ol>
                {proposal.tasks
                  .filter((x) => x.week === w)
                  .map((x, i) => (
                    <li key={i}>
                      {x.title}{" "}
                      <span className="hint">
                        · {x.minutes} {webCopy.tasks.minutes}
                      </span>
                      <span className="est">{webCopy.tasks.estimate}</span>
                    </li>
                  ))}
              </ol>
            </div>
          ))}

          {proposal.laterPhases.length > 0 && (
            <>
              <h4>{t.laterTitle}</h4>
              <ul>
                {proposal.laterPhases.map((p, i) => (
                  <li key={i}>
                    <b>{p.title}</b>: {p.purpose}{" "}
                    <span className="hint">· {t.hours(p.minutes)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {proposal.assumptions.length > 0 && (
            <>
              <h4>{t.assumptionsTitle}</h4>
              <ul>
                {proposal.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </>
          )}

          <div className="btnrow">
            <button className="btn small primary" type="button" onClick={() => apply("append")}>
              {t.append}
            </button>
            <button className="btn small" type="button" onClick={() => apply("replace")}>
              {t.replace}
            </button>
            <button className="btn small ghost" type="button" onClick={() => setProposal(null)}>
              {t.discard}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
