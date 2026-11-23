"use client";
import { useMemo, useState, useTransition } from "react";
import { Logo } from "@/components/Logo";
import { WEEKDAY_LONG, errorText, webCopy } from "@/copy/web";
import type { SetupData } from "@/db/setup-repo";
import { completeness } from "@/lib/completeness";
import { addDaysToDateKey, weekdayOfDateKey, type Weekday } from "@/lib/time";
import {
  saveBlocksAction,
  saveGoalsAction,
  saveHabitsAction,
  saveProfileAction,
  saveTasksAction,
  signOutAction,
} from "./actions";
import { GoalsStep } from "./goals-step";
import { HabitsStep } from "./habits-step";
import { buildPreview, fromSetupData, profileToInput, type SetupState } from "./model";
import { ProfileStep } from "./profile-step";
import { SidePanel } from "./side-panel";
import { WeekStep } from "./week-step";

export interface StepProps {
  state: SetupState;
  setState: (update: (s: SetupState) => SetupState) => void;
}

const t = webCopy;

export function SetupApp({
  initial,
  today,
  botUsername,
}: {
  initial: SetupData;
  today: string;
  botUsername: string;
}) {
  const [state, setStateRaw] = useState(() => fromSetupData(initial));
  const [step, setStep] = useState(0);
  const [enterKey, setEnterKey] = useState(0);
  const [openGoal, setOpenGoal] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  const todayWeekday = weekdayOfDateKey(today);
  const weekStart = addDaysToDateKey(today, -todayWeekday);
  const [viewDay, setViewDay] = useState<Weekday>(todayWeekday);
  const viewDate = addDaysToDateKey(weekStart, viewDay);
  const preview = useMemo(() => buildPreview(state, viewDate), [state, viewDate]);

  const setState = (update: (s: SetupState) => SetupState) => {
    setMessage(null);
    setStateRaw(update);
  };

  const meter = completeness({
    profileSaved: state.profileSaved,
    goals: state.goals
      .filter((g) => g.status === "active")
      .map((g) => ({
        title: g.title,
        deadline: g.deadline,
        currentLevel: g.currentLevel,
        taskCount: g.tasks.length,
      })),
    blockCount: state.blocks.length,
    habitCount: state.habits.length,
    telegramLinked: state.telegram.linked,
  });

  async function saveProfile(s: SetupState): Promise<string | null> {
    let input;
    try {
      input = profileToInput(s.profile);
    } catch {
      return "invalid";
    }
    const r = await saveProfileAction(input);
    if (!r.ok) return r.error;
    setStateRaw((x) => ({ ...x, profileSaved: true }));
    return null;
  }

  async function saveGoalsAndTasks(s: SetupState): Promise<string | null> {
    const r = await saveGoalsAction(
      s.goals.map((g) => ({
        id: g.id,
        key: g.key,
        title: g.title,
        deadline: g.deadline,
        currentLevel: g.currentLevel,
        status: g.status,
      })),
    );
    if (!r.ok) return r.error;
    const goalIds = r.data;
    const taskIds: Record<string, string> = {};
    for (const g of s.goals) {
      const goalId = goalIds[g.key];
      if (!goalId) continue;
      const tr = await saveTasksAction({
        goalId,
        tasks: g.tasks
          .filter((x) => x.title.trim())
          .map((x) => ({
            id: x.id,
            key: x.key,
            title: x.title,
            estimatedMinutes: x.minutes,
            done: x.done,
          })),
      });
      if (!tr.ok) return tr.error;
      Object.assign(taskIds, tr.data);
    }
    setStateRaw((x) => ({
      ...x,
      goals: x.goals.map((g) => ({
        ...g,
        id: goalIds[g.key] ?? g.id,
        tasks: g.tasks
          .filter((k) => k.title.trim())
          .map((k) => ({
            ...k,
            id: taskIds[k.key] ?? k.id,
            remaining: k.done ? 0 : (k.remaining ?? k.minutes),
          })),
      })),
    }));
    return null;
  }

  async function saveStep(s: SetupState, which: number): Promise<string | null> {
    if (which === 0) return saveProfile(s);
    if (which === 1) return saveGoalsAndTasks(s);
    if (which === 2) {
      const r = await saveBlocksAction(
        s.blocks.map(({ weekday, startMinute, endMinute, title }) => ({
          weekday,
          startMinute,
          endMinute,
          title: title.trim() || t.week.newBlock,
        })),
      );
      return r.ok ? null : r.error;
    }
    // Step 4: habits (and the profile, since merging sleep/wake can change it).
    const p = await saveProfile(s);
    if (p) return p;
    const r = await saveHabitsAction(
      s.habits.map((h) => ({
        id: h.id,
        key: h.key,
        title: h.title,
        minute: h.minute,
        durationMinutes: h.durationMinutes,
        weekdays: h.weekdays,
        chainKey: h.chainKey,
      })),
    );
    if (!r.ok) return r.error;
    setStateRaw((x) => ({
      ...x,
      habits: x.habits.map((h) => ({ ...h, id: r.data[h.key] ?? h.id })),
    }));
    return null;
  }

  function go(target: number, save: boolean) {
    startSaving(async () => {
      if (save) {
        const error = await saveStep(state, step);
        if (error) {
          setMessage({ ok: false, text: errorText(error) });
          return;
        }
      }
      setMessage(save && target === step ? { ok: true, text: t.nav.saved } : null);
      if (target !== step) {
        setStep(target);
        setOpenGoal(null);
        setEnterKey((k) => k + 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  const stepProps: StepProps = { state, setState };

  return (
    <div className="page">
      <header className="top">
        <Logo />
        <div className="ttl">
          <h1>{t.appName}</h1>
          <p className="hint">{t.header.hint}</p>
        </div>
        <span className="pill">
          {WEEKDAY_LONG[todayWeekday]}, {today.slice(8, 10)}/{today.slice(5, 7)}
        </span>
        <form action={signOutAction}>
          <button className="btn small ghost" type="submit">
            {t.header.signOut}
          </button>
        </form>
      </header>

      <div className="wrap">
        <main>
          <nav className="stepper" aria-label="Các bước">
            {t.steps.map((label, i) => (
              <button
                key={label}
                type="button"
                className={i < step ? "was" : undefined}
                aria-current={i === step ? "step" : undefined}
                disabled={saving}
                onClick={() => i !== step && go(i, true)}
              >
                <span className="num">{i < step ? "✓" : i + 1}</span>
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <section className="card enter" key={`${step}-${enterKey}-${openGoal ?? ""}`}>
            {step === 0 && <ProfileStep {...stepProps} />}
            {step === 1 && (
              <GoalsStep {...stepProps} openGoal={openGoal} setOpenGoal={setOpenGoal} />
            )}
            {step === 2 && (
              <WeekStep
                {...stepProps}
                viewDay={viewDay}
                setViewDay={setViewDay}
                overlay={preview.overlay}
              />
            )}
            {step === 3 && <HabitsStep {...stepProps} botUsername={botUsername} />}

            {!(step === 1 && openGoal) && (
              <div className="nav">
                <button
                  className="btn"
                  type="button"
                  disabled={step === 0 || saving}
                  onClick={() => go(step - 1, true)}
                >
                  {t.nav.back}
                </button>
                <span className="msg-area" role="status" aria-live="polite">
                  {message && <span className={message.ok ? "ok-msg" : "err"}>{message.text}</span>}
                </span>
                <button
                  className="btn primary"
                  type="button"
                  disabled={saving}
                  onClick={() => go(step < 3 ? step + 1 : step, true)}
                >
                  {saving ? t.nav.saving : step < 3 ? t.nav.saveNext : t.nav.saveDone}
                </button>
              </div>
            )}
          </section>
        </main>

        <SidePanel
          meter={meter}
          weekStart={weekStart}
          viewDay={viewDay}
          setViewDay={setViewDay}
          view={preview.view}
        />
      </div>
    </div>
  );
}
