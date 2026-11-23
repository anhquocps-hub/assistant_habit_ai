"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { FeedbackProvider, useFeedback } from "@/components/ui/feedback";
import { WEEKDAY_LONG, errorText, webCopy } from "@/copy/web";
import type { SetupData } from "@/db/setup-repo";
import { completeness } from "@/lib/completeness";
import { addDaysToDateKey, weekdayOfDateKey, type Weekday } from "@/lib/time";
import {
  saveBlocksAction,
  saveGoalsStepAction,
  saveHabitsStepAction,
  saveProfileAction,
  signOutAction,
} from "./actions";
import { GoalsStep } from "./goals-step";
import { HabitsStep } from "./habits-step";
import {
  buildPreview,
  fromSetupData,
  goalIndexBySlot,
  profileToInput,
  type SetupState,
} from "./model";
import { ProfileStep } from "./profile-step";
import { SidePanel } from "./side-panel";
import { WeekStep } from "./week-step";

export interface StepProps {
  state: SetupState;
  setState: (update: (s: SetupState) => SetupState) => void;
}

const t = webCopy;

export function SetupApp(props: { initial: SetupData; today: string; botUsername: string }) {
  return (
    <FeedbackProvider>
      <SetupInner {...props} />
    </FeedbackProvider>
  );
}

function SetupInner({
  initial,
  today,
  botUsername,
}: {
  initial: SetupData;
  today: string;
  botUsername: string;
}) {
  const { toast } = useFeedback();
  const [state, setState] = useState(() => fromSetupData(initial));
  const [step, setStep] = useState(0);
  const [enterKey, setEnterKey] = useState(0);
  const [openGoal, setOpenGoal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Synchronous guard: a second click before React re-renders must not send a second request.
  const inFlight = useRef(false);
  // Latest state for async callbacks started from a child (the AI box saves before generating).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const saveGoalForAi = async (goalKey: string) => {
    const r = await saveGoals(stateRef.current);
    return { goalId: r.goalIds[goalKey] ?? null, error: r.error };
  };

  const todayWeekday = weekdayOfDateKey(today);
  const thisMonday = addDaysToDateKey(today, -todayWeekday);
  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart = addDaysToDateKey(thisMonday, weekOffset * 7);
  const [viewDay, setViewDay] = useState<Weekday>(todayWeekday);
  const viewDate = addDaysToDateKey(weekStart, viewDay);
  const preview = useMemo(() => buildPreview(state, viewDate), [state, viewDate]);

  const meter = completeness({
    profileSaved: state.profileSaved,
    goals: state.goals
      .filter((g) => g.status === "active")
      .map((g) => ({
        title: g.title,
        deadline: g.deadline,
        currentLevel: g.currentLevel,
        taskCount: g.tasks.filter((x) => !x.dropped).length,
      })),
    blockCount: state.blocks.length,
    habitCount: state.habits.length,
    telegramLinked: state.telegram.linked,
  });

  /** Saves one step with exactly one Server Action call. Returns an error code or null. */
  async function saveStep(s: SetupState, which: number): Promise<string | null> {
    let profile;
    try {
      profile = profileToInput(s.profile);
    } catch {
      return "invalid";
    }

    if (which === 0) {
      const r = await saveProfileAction(profile);
      if (!r.ok) return r.error;
      setState((x) => ({ ...x, profileSaved: true }));
      return null;
    }

    if (which === 1) return (await saveGoals(s)).error;

    if (which === 2) {
      const r = await saveBlocksAction(
        s.blocks.map(({ weekday, startMinute, endMinute, title, repeatWeeks, anchorDate }) => ({
          weekday,
          startMinute,
          endMinute,
          title: title.trim() || t.week.newBlock,
          repeatWeeks,
          anchorDate: repeatWeeks > 1 ? anchorDate : null,
        })),
      );
      return r.ok ? null : r.error;
    }

    return saveHabitsStep(s, profile);
  }

  /** Step 2 save, also used by the AI box (it needs the goal saved to read it on the server). */
  async function saveGoals(
    s: SetupState,
  ): Promise<{ error: string | null; goalIds: Record<string, string> }> {
    {
      const live = (g: SetupState["goals"][number]) => g.tasks.filter((x) => x.title.trim());
      const r = await saveGoalsStepAction({
        goals: s.goals.map((g) => ({
          id: g.id,
          key: g.key,
          title: g.title,
          deadline: g.deadline,
          currentLevel: g.currentLevel,
          status: g.status,
        })),
        tasks: Object.fromEntries(
          s.goals.map((g) => [
            g.key,
            live(g).map((x) => ({
              id: x.id,
              key: x.key,
              title: x.title,
              estimatedMinutes: x.minutes,
              done: x.done,
              isEstimate: x.isEstimate,
              dropped: x.dropped ?? false,
            })),
          ]),
        ),
      });
      if (!r.ok) return { error: r.error, goalIds: {} };
      const { goalIds, taskIds } = r.data;
      setState((x) => ({
        ...x,
        goals: x.goals.map((g) => ({
          ...g,
          id: goalIds[g.key] ?? g.id,
          tasks: live(g).map((k) => ({
            ...k,
            id: taskIds[k.key] ?? k.id,
            remaining: k.done ? 0 : (k.remaining ?? k.minutes),
          })),
        })),
      }));
      return { error: null, goalIds };
    }
  }

  async function saveHabitsStep(
    s: SetupState,
    profile: ReturnType<typeof profileToInput>,
  ): Promise<string | null> {
    const r = await saveHabitsStepAction({
      profile,
      habits: s.habits.map((h) => ({
        id: h.id,
        key: h.key,
        title: h.title,
        minute: h.minute,
        durationMinutes: h.durationMinutes,
        weekdays: h.weekdays,
        chainKey: h.chainKey,
      })),
    });
    if (!r.ok) return r.error;
    setState((x) => ({
      ...x,
      profileSaved: true,
      habits: x.habits.map((h) => ({ ...h, id: r.data[h.key] ?? h.id })),
    }));
    return null;
  }

  async function go(target: number) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const code = await saveStep(state, step);
      if (code) {
        setError(errorText(code));
        toast(errorText(code), "error");
        return;
      }
      if (target === step) {
        toast(step === 3 ? t.feedback.savedAll(state.profile.morning) : t.feedback.saved);
      } else {
        setStep(target);
        setOpenGoal(null);
        setEnterKey((k) => k + 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const stepProps: StepProps = {
    state,
    setState: (update) => {
      setError(null);
      setState(update);
    },
  };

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
          <button className="btn small signout" type="submit">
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
                onClick={() => i !== step && go(i)}
              >
                <span className="num">{i < step ? "✓" : i + 1}</span>
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <section className="card enter" key={`${step}-${enterKey}-${openGoal ?? ""}`}>
            {step === 0 && <ProfileStep {...stepProps} />}
            {step === 1 && (
              <GoalsStep
                {...stepProps}
                openGoal={openGoal}
                setOpenGoal={setOpenGoal}
                hasKey={state.apiKey != null}
                onGoToKeys={() => go(3)}
                saveGoalForAi={saveGoalForAi}
              />
            )}
            {step === 2 && (
              <WeekStep
                {...stepProps}
                weekStart={weekStart}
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
                  onClick={() => go(step - 1)}
                >
                  {t.nav.back}
                </button>
                <span className="msg-area" role="status" aria-live="polite">
                  {error && <span className="err">{error}</span>}
                </span>
                <button
                  className="btn primary"
                  type="button"
                  disabled={saving}
                  onClick={() => go(step < 3 ? step + 1 : step)}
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
          weekOffset={weekOffset}
          setWeekOffset={setWeekOffset}
          viewDay={viewDay}
          setViewDay={setViewDay}
          view={preview.view}
          evening={preview.evening}
          colors={goalIndexBySlot(preview)}
        />
      </div>
    </div>
  );
}
