"use client";
import {
  ArrowUpToLine,
  Check,
  ChevronDown,
  ChevronUp,
  Hourglass,
  MoreHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AutoTextarea } from "@/components/ui/AutoTextarea";
import { IconButton } from "@/components/ui/IconButton";
import { useFeedback } from "@/components/ui/feedback";
import { webCopy } from "@/copy/web";
import { addDaysToDateKey, toDateKey } from "@/lib/time";
import { AiBox } from "./ai-box";
import { ImportBox } from "./import-box";
import { newKey, type GoalDraft, type GoalStatus, type TaskDraft } from "./model";
import type { StepProps } from "./setup-app";

const t = webCopy.goals;
const MAX_ACTIVE = 3;

export function GoalsStep({
  state,
  setState,
  openGoal,
  setOpenGoal,
  hasKey,
  onGoToKeys,
  saveGoalForAi,
}: StepProps & {
  openGoal: string | null;
  setOpenGoal: (k: string | null) => void;
  hasKey: boolean;
  onGoToKeys: () => void;
  saveGoalForAi: (goalKey: string) => Promise<{ goalId: string | null; error: string | null }>;
}) {
  const { toast, confirm } = useFeedback();
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const active = state.goals.filter((g) => g.status === "active");
  const waiting = state.goals.filter((g) => g.status === "waiting" || g.status === "paused");
  const done = state.goals.filter((g) => g.status === "done");

  // Scroll to and highlight a goal that was just added (e.g. straight into the waiting list).
  useEffect(() => {
    if (!flashKey) return;
    document
      .getElementById(`goal-${flashKey}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setFlashKey(null), 1600);
    return () => clearTimeout(timer);
  }, [flashKey]);

  const update = (key: string, patch: Partial<GoalDraft>) =>
    setState((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.key === key ? { ...g, ...patch } : g)),
    }));

  const setStatus = (key: string, status: GoalStatus) => {
    if (status === "active" && active.length >= MAX_ACTIVE) {
      toast(webCopy.feedback.activateFull, "info");
      return;
    }
    setState((s) => {
      // A goal moved to "active" goes last among active goals (lowest priority).
      const goal = s.goals.find((g) => g.key === key)!;
      const rest = s.goals.filter((g) => g.key !== key);
      const lastActive = rest.reduce((idx, g, i) => (g.status === "active" ? i : idx), -1);
      rest.splice(status === "active" ? lastActive + 1 : rest.length, 0, { ...goal, status });
      return { ...s, goals: rest };
    });
    setFlashKey(key);
  };

  const moveActive = (key: string, dir: -1 | 1) =>
    setState((s) => {
      const goals = [...s.goals];
      const idx = goals.findIndex((g) => g.key === key);
      let j = idx + dir;
      while (j >= 0 && j < goals.length && goals[j]!.status !== "active") j += dir;
      if (j < 0 || j >= goals.length) return s;
      [goals[idx], goals[j]] = [goals[j]!, goals[idx]!];
      return { ...s, goals };
    });

  const addGoal = () => {
    const key = newKey();
    const isActive = active.length < MAX_ACTIVE;
    setState((s) => {
      const today = toDateKey(new Date(), s.profile.timeZone);
      const goal: GoalDraft = {
        key,
        id: null,
        title: "",
        deadline: addDaysToDateKey(today, 90),
        currentLevel: "",
        status: isActive ? "active" : "waiting",
        createdAt: new Date().toISOString(),
        tasks: [],
      };
      return { ...s, goals: [...s.goals, goal] };
    });
    if (!isActive) toast(webCopy.feedback.goalToWaiting, "info");
    setFlashKey(key);
  };

  const removeGoal = async (key: string) => {
    const ok = await confirm({
      title: webCopy.confirm.removeGoalTitle,
      body: webCopy.confirm.removeGoalBody,
      confirmLabel: webCopy.confirm.removeGoalOk,
      cancelLabel: webCopy.confirm.keep,
      danger: true,
    });
    if (ok) setState((s) => ({ ...s, goals: s.goals.filter((g) => g.key !== key) }));
  };

  const opened = openGoal ? state.goals.find((g) => g.key === openGoal) : undefined;
  if (opened) {
    return (
      <TaskList
        goal={opened}
        defaultMinutes={state.profile.session}
        hasKey={hasKey}
        onGoToKeys={onGoToKeys}
        saveGoal={() => saveGoalForAi(opened.key)}
        colorIndex={Math.max(0, active.indexOf(opened))}
        onChange={(tasks) => update(opened.key, { tasks })}
        onBack={() => setOpenGoal(null)}
      />
    );
  }

  return (
    <>
      <h2>{t.title}</h2>
      <p className="hint">{t.hint}</p>
      {active.length === 0 && (
        <p className="hint" style={{ marginTop: 14 }}>
          {t.empty}
        </p>
      )}

      {active.map((g, i) => (
        <div
          className={`goal g${i + 1}${flashKey === g.key ? " flash" : ""}`}
          key={g.key}
          id={`goal-${g.key}`}
        >
          <header>
            <span className="pri">{t.priority(i + 1)}</span>
            <span className="grow" />
            <div className="btn-group">
              <IconButton
                icon={ChevronUp}
                label={t.up}
                disabled={i === 0}
                onClick={() => moveActive(g.key, -1)}
              />
              <IconButton
                icon={ChevronDown}
                label={t.down}
                disabled={i === active.length - 1}
                onClick={() => moveActive(g.key, 1)}
              />
              <Menu
                label={t.more}
                items={[
                  {
                    icon: Hourglass,
                    label: t.toWaiting,
                    onSelect: () => setStatus(g.key, "waiting"),
                  },
                  { icon: Check, label: t.markDone, onSelect: () => setStatus(g.key, "done") },
                  {
                    icon: Trash2,
                    label: t.remove,
                    danger: true,
                    onSelect: () => removeGoal(g.key),
                  },
                ]}
              />
            </div>
          </header>
          <div className="grid2">
            <div className="field full">
              <label htmlFor={`g-${g.key}-name`}>{t.name}</label>
              <input
                id={`g-${g.key}-name`}
                type="text"
                value={g.title}
                placeholder={t.namePh}
                aria-invalid={!g.title.trim() || undefined}
                onChange={(e) => update(g.key, { title: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor={`g-${g.key}-dl`}>{t.deadline}</label>
              <input
                id={`g-${g.key}-dl`}
                type="date"
                value={g.deadline}
                onChange={(e) => update(g.key, { deadline: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor={`g-${g.key}-lv`}>{t.level}</label>
              <input
                id={`g-${g.key}-lv`}
                type="text"
                value={g.currentLevel}
                placeholder={t.levelPh}
                onChange={(e) => update(g.key, { currentLevel: e.target.value })}
              />
            </div>
            <Roadmap goal={g} colorIndex={i} onOpen={() => setOpenGoal(g.key)} />
          </div>
        </div>
      ))}

      <div className="btnrow">
        <button className="btn small" type="button" onClick={addGoal}>
          {t.add}
        </button>
      </div>

      {waiting.length > 0 && (
        <div className="sub">
          <h3>{t.waitingTitle}</h3>
          <p className="hint">{t.waitingHint}</p>
          <div className="waitlist">
            {waiting.map((g) => (
              <div
                className={`waitrow${flashKey === g.key ? " goal flash" : ""}`}
                key={g.key}
                id={`goal-${g.key}`}
              >
                <input
                  type="text"
                  aria-label={t.name}
                  value={g.title}
                  placeholder={t.namePh}
                  onChange={(e) => update(g.key, { title: e.target.value })}
                />
                <button
                  className="btn small"
                  type="button"
                  onClick={() => setStatus(g.key, "active")}
                >
                  {t.activate}
                </button>
                <button
                  className="btn small ghost"
                  type="button"
                  onClick={() => setOpenGoal(g.key)}
                >
                  {t.openTasks}
                </button>
                <IconButton
                  icon={X}
                  label={t.remove}
                  variant="danger"
                  onClick={() => removeGoal(g.key)}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {done.length > 0 && (
        <div className="sub">
          <h3>{t.doneTitle}</h3>
          <div className="waitlist">
            {done.map((g) => (
              <div className="waitrow" key={g.key} id={`goal-${g.key}`}>
                <span>✓ {g.title}</span>
                <button
                  className="btn small ghost"
                  type="button"
                  onClick={() => setStatus(g.key, "active")}
                >
                  {t.activate}
                </button>
                <span />
                <IconButton
                  icon={X}
                  label={t.remove}
                  variant="danger"
                  onClick={() => removeGoal(g.key)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Small "⋯" menu; closes on outside click or Escape. */
function Menu({
  label,
  items,
}: {
  label: string;
  items: { icon: typeof Check; label: string; onSelect: () => void; danger?: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <IconButton icon={MoreHorizontal} label={label} onClick={() => setOpen(!open)} />
      {open && (
        <div className="menu-list" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={it.danger ? "danger" : undefined}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              <it.icon size={16} strokeWidth={2.4} aria-hidden="true" />
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Roadmap({
  goal,
  colorIndex,
  onOpen,
}: {
  goal: GoalDraft;
  colorIndex: number;
  onOpen: () => void;
}) {
  const live = goal.tasks.filter((x) => x.title.trim() && !x.dropped);
  const doneCount = live.filter((x) => x.done).length;
  const next = live.find((x) => !x.done);
  return (
    <div className={`full rm g${colorIndex + 1}`}>
      <div className="rmtop">
        <span>{live.length ? <b>{t.progress(doneCount, live.length)}</b> : t.noTasks}</span>
        {live.length > 0 && <span className="hint">{t.next(next ? next.title : t.allDone)}</span>}
      </div>
      {live.length > 0 && (
        <div className="rmbar">
          <i style={{ width: `${(doneCount / live.length) * 100}%` }} />
        </div>
      )}
      <button className="btn small" type="button" onClick={onOpen}>
        {live.length ? t.openTasks : t.addTasks}
      </button>
    </div>
  );
}

const tt = webCopy.tasks;

function TaskList({
  goal,
  defaultMinutes,
  hasKey,
  onGoToKeys,
  saveGoal,
  colorIndex,
  onChange: setTasks,
  onBack,
}: {
  goal: GoalDraft;
  defaultMinutes: number;
  hasKey: boolean;
  onGoToKeys: () => void;
  saveGoal: () => Promise<{ goalId: string | null; error: string | null }>;
  colorIndex: number;
  onChange: (tasks: TaskDraft[]) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [draftMinutes, setDraftMinutes] = useState(50);
  // Tasks dropped with the evening "Bỏ" button sit apart, after the list, until restored.
  const tasks = goal.tasks.filter((x) => !x.dropped);
  const dropped = goal.tasks.filter((x) => x.dropped);
  const onChange = (list: TaskDraft[]) => setTasks([...list, ...dropped]);
  const restore = (key: string) =>
    setTasks([...tasks, ...dropped.map((x) => (x.key === key ? { ...x, dropped: false } : x))]);
  const nextIdx = tasks.findIndex((x) => !x.done && x.title.trim());
  const doneCount = tasks.filter((x) => x.done).length;

  const patch = (i: number, p: Partial<TaskDraft>) =>
    onChange(tasks.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= tasks.length) return;
    const list = [...tasks];
    list.splice(to, 0, list.splice(i, 1)[0]!);
    onChange(list);
  };
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    onChange([
      ...tasks,
      {
        key: newKey(),
        id: null,
        title,
        minutes: clampMinutes(String(draftMinutes)),
        done: false,
        remaining: null,
        isEstimate: false,
      },
    ]);
    setDraft("");
  };

  return (
    <>
      <button className="btn small ghost" type="button" onClick={onBack}>
        {tt.back}
      </button>
      <h2 style={{ marginTop: 12 }}>{goal.title || "…"}</h2>
      <p className="hint">{tt.hint}</p>

      <div className={`taskprog g${colorIndex + 1}`}>
        <div className="rmtop">
          <span>
            <b>{webCopy.goals.progress(doneCount, tasks.length)}</b>
          </span>
        </div>
        <div className="rmbar">
          <i style={{ width: `${tasks.length ? (doneCount / tasks.length) * 100 : 0}%` }} />
        </div>
      </div>

      <ol className="tasks">
        {tasks.length === 0 && <li className="hint">{tt.empty}</li>}
        {tasks.map((x, i) => (
          <li
            key={x.key}
            className={`task${x.done ? " done" : ""}${i === nextIdx ? " next" : ""}`}
            style={{ ["--i" as string]: Math.min(i, 12) }}
          >
            <input
              type="checkbox"
              aria-label={tt.done}
              checked={x.done}
              onChange={() => patch(i, { done: !x.done })}
            />
            <div className="tn">
              <AutoTextarea
                ariaLabel={tt.name}
                value={x.title}
                onChange={(v) => patch(i, { title: v })}
              />
              <span>
                {i === nextIdx && <span className="badge">{tt.next}</span>}
                {x.isEstimate && <span className="est">{tt.estimate}</span>}
              </span>
            </div>
            <label className="mm">
              <input
                type="number"
                inputMode="numeric"
                min={5}
                max={600}
                step={5}
                aria-label={tt.mins}
                value={x.minutes || ""}
                onChange={(e) =>
                  // The user now owns this number: drop the "ước tính" label.
                  patch(i, { minutes: Math.round(Number(e.target.value)) || 0, isEstimate: false })
                }
                onBlur={(e) => patch(i, { minutes: clampMinutes(e.target.value) })}
              />
              <em>{tt.minutes}</em>
            </label>
            <div className="acts">
              <IconButton
                icon={ArrowUpToLine}
                label={tt.top}
                disabled={i === 0}
                onClick={() => move(i, 0)}
              />
              <IconButton
                icon={ChevronUp}
                label={tt.up}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              />
              <IconButton
                icon={ChevronDown}
                label={tt.down}
                disabled={i === tasks.length - 1}
                onClick={() => move(i, i + 1)}
              />
              <IconButton
                icon={X}
                label={tt.del}
                variant="danger"
                onClick={() => onChange(tasks.filter((_, k) => k !== i))}
              />
            </div>
          </li>
        ))}
      </ol>

      {dropped.length > 0 && (
        <details className="dropped">
          <summary>{tt.dropped(dropped.length)}</summary>
          <p className="hint">{tt.droppedHint}</p>
          <ul>
            {dropped.map((x) => (
              <li key={x.key}>
                <span>
                  {x.title} · {x.minutes} {tt.minutes}
                </span>
                <button className="btn small ghost" type="button" onClick={() => restore(x.key)}>
                  {tt.restore}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="addrow">
        <input
          type="text"
          aria-label={tt.addPh}
          placeholder={tt.addPh}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <label className="mm">
          <input
            type="number"
            min={5}
            max={600}
            step={5}
            aria-label={tt.mins}
            value={draftMinutes || ""}
            onChange={(e) => setDraftMinutes(Math.round(Number(e.target.value)) || 0)}
            onBlur={(e) => setDraftMinutes(clampMinutes(e.target.value))}
          />
          <em>{tt.minutes}</em>
        </label>
        <button className="btn small" type="button" onClick={add}>
          {tt.add}
        </button>
      </div>
      <AiBox
        hasKey={hasKey}
        hasTasks={tasks.some((x) => x.title.trim())}
        doneCount={doneCount}
        onGoToKeys={onGoToKeys}
        saveGoal={saveGoal}
        onApply={(proposed, mode) => {
          const added: TaskDraft[] = proposed.map((p) => ({
            key: newKey(),
            id: null,
            title: p.title,
            minutes: p.minutes,
            done: false,
            remaining: null,
            isEstimate: true,
          }));
          onChange(mode === "append" ? [...tasks, ...added] : added);
        }}
      />
      <ImportBox
        defaultMinutes={defaultMinutes}
        doneCount={doneCount}
        onApply={(parsed, mode) => {
          const added: TaskDraft[] = parsed.map((p) => ({
            key: newKey(),
            id: null,
            title: p.title,
            minutes: p.minutes,
            done: p.done,
            remaining: null,
            isEstimate: false,
          }));
          onChange(mode === "append" ? [...tasks, ...added] : added);
        }}
      />

      <div className="nav">
        <span />
        <button className="btn primary" type="button" onClick={onBack}>
          {tt.backDone}
        </button>
      </div>
    </>
  );
}

function clampMinutes(v: string): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 5;
  return Math.min(600, Math.max(5, n));
}
