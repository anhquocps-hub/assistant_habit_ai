"use client";
import { useState } from "react";
import { webCopy } from "@/copy/web";
import { addDaysToDateKey, toDateKey } from "@/lib/time";
import { newKey, type GoalDraft, type GoalStatus, type TaskDraft } from "./model";
import type { StepProps } from "./setup-app";

const t = webCopy.goals;
const MAX_ACTIVE = 3;

export function GoalsStep({
  state,
  setState,
  openGoal,
  setOpenGoal,
}: StepProps & { openGoal: string | null; setOpenGoal: (k: string | null) => void }) {
  const active = state.goals.filter((g) => g.status === "active");
  const waiting = state.goals.filter((g) => g.status === "waiting" || g.status === "paused");
  const done = state.goals.filter((g) => g.status === "done");

  const update = (key: string, patch: Partial<GoalDraft>) =>
    setState((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.key === key ? { ...g, ...patch } : g)),
    }));

  const setStatus = (key: string, status: GoalStatus) =>
    setState((s) => {
      // Moving a goal to "active" puts it last among active goals (lowest priority).
      const goal = s.goals.find((g) => g.key === key)!;
      const rest = s.goals.filter((g) => g.key !== key);
      const lastActive = rest.reduce((idx, g, i) => (g.status === "active" ? i : idx), -1);
      rest.splice(status === "active" ? lastActive + 1 : rest.length, 0, { ...goal, status });
      return { ...s, goals: rest };
    });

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

  const addGoal = () =>
    setState((s) => {
      const today = toDateKey(new Date(), s.profile.timeZone);
      const isActive = s.goals.filter((g) => g.status === "active").length < MAX_ACTIVE;
      const goal: GoalDraft = {
        key: newKey(),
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

  const removeGoal = (key: string) => {
    if (!window.confirm(t.removeConfirm)) return;
    setState((s) => ({ ...s, goals: s.goals.filter((g) => g.key !== key) }));
  };

  const opened = openGoal ? state.goals.find((g) => g.key === openGoal) : undefined;
  if (opened) {
    return (
      <TaskList
        goal={opened}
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
        <div className={`goal g${i + 1}`} key={g.key}>
          <header>
            <span className="pri">{t.priority(i + 1)}</span>
            <span className="grow" />
            <button
              className="icon"
              type="button"
              aria-label={t.up}
              title={t.up}
              disabled={i === 0}
              onClick={() => moveActive(g.key, -1)}
            >
              ↑
            </button>
            <button
              className="icon"
              type="button"
              aria-label={t.down}
              title={t.down}
              disabled={i === active.length - 1}
              onClick={() => moveActive(g.key, 1)}
            >
              ↓
            </button>
            <button
              className="btn small ghost"
              type="button"
              onClick={() => setStatus(g.key, "waiting")}
            >
              {t.toWaiting}
            </button>
            <button
              className="btn small ghost"
              type="button"
              onClick={() => setStatus(g.key, "done")}
            >
              {t.markDone}
            </button>
            <button
              className="icon"
              type="button"
              aria-label={t.remove}
              title={t.remove}
              onClick={() => removeGoal(g.key)}
            >
              ×
            </button>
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
              <div className="waitrow" key={g.key}>
                <input
                  className="grow"
                  type="text"
                  aria-label={t.name}
                  value={g.title}
                  placeholder={t.namePh}
                  onChange={(e) => update(g.key, { title: e.target.value })}
                />
                <button
                  className="btn small"
                  type="button"
                  disabled={active.length >= MAX_ACTIVE}
                  title={active.length >= MAX_ACTIVE ? t.activateFull : undefined}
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
                <button
                  className="icon"
                  type="button"
                  aria-label={t.remove}
                  onClick={() => removeGoal(g.key)}
                >
                  ×
                </button>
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
              <div className="waitrow" key={g.key}>
                <span className="grow">✓ {g.title}</span>
                <button
                  className="btn small ghost"
                  type="button"
                  disabled={active.length >= MAX_ACTIVE}
                  onClick={() => setStatus(g.key, "active")}
                >
                  {t.activate}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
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
  const live = goal.tasks.filter((x) => x.title.trim());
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
  colorIndex,
  onChange,
  onBack,
}: {
  goal: GoalDraft;
  colorIndex: number;
  onChange: (tasks: TaskDraft[]) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [draftMinutes, setDraftMinutes] = useState(50);
  const tasks = goal.tasks;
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
              <input
                type="text"
                aria-label={tt.name}
                value={x.title}
                onChange={(e) => patch(i, { title: e.target.value })}
              />
              {i === nextIdx && <span className="badge">{tt.next}</span>}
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
                onChange={(e) => patch(i, { minutes: Math.round(Number(e.target.value)) || 0 })}
                onBlur={(e) => patch(i, { minutes: clampMinutes(e.target.value) })}
              />
              <em>{tt.minutes}</em>
            </label>
            <div className="acts">
              <button
                className="icon"
                type="button"
                aria-label={tt.top}
                title={tt.top}
                disabled={i === 0}
                onClick={() => move(i, 0)}
              >
                ⤒
              </button>
              <button
                className="icon"
                type="button"
                aria-label={tt.up}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                ↑
              </button>
              <button
                className="icon"
                type="button"
                aria-label={tt.down}
                disabled={i === tasks.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
              <button
                className="icon"
                type="button"
                aria-label={tt.del}
                onClick={() => onChange(tasks.filter((_, k) => k !== i))}
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ol>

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
      <p className="hint" style={{ marginTop: 10 }}>
        {tt.pasteLater}
      </p>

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
