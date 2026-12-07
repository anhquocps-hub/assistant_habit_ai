"use client";
import { X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { TimeInput } from "@/components/ui/TimeInput";
import { useFeedback } from "@/components/ui/feedback";
import { WEEKDAY_SHORT, errorText, webCopy } from "@/copy/web";
import {
  ALL_WEEKDAYS,
  MAX_HABITS,
  MIN_SLEEP_MINUTES,
  applySuggestion,
  eveningTimeAfter,
  habitSuggestions,
  habitsAfterEvening,
  sleepMinutes,
} from "@/lib/habits";
import type { KeyProvider } from "@/lib/setup-schemas";
import { formatHHmm, parseHHmm, type Weekday } from "@/lib/time";
import {
  createLinkCodeAction,
  deleteAllDataAction,
  deleteApiKeyAction,
  saveApiKeyAction,
  telegramStatusAction,
  unlinkTelegramAction,
} from "./actions";
import { newKey, type HabitItem } from "./model";
import type { StepProps } from "./setup-app";

const t = webCopy.habits;

export function HabitsStep({ state, setState, botUsername }: StepProps & { botUsername: string }) {
  const habits = state.habits;
  const full = habits.length >= MAX_HABITS;
  const suggestions = habitSuggestions(habits);
  const evening = safe(state.profile.evening);
  const late = evening == null ? [] : habitsAfterEvening(habits, evening);

  const setHabits = (fn: (h: HabitItem[]) => HabitItem[]) =>
    setState((s) => ({ ...s, habits: fn(s.habits) }));
  const patch = (key: string, p: Partial<HabitItem>) =>
    setHabits((list) => list.map((h) => (h.key === key ? { ...h, ...p } : h)));
  const title = (key: string) => habits.find((h) => h.key === key)?.title ?? "";

  const merge = (i: number) =>
    setState((s) => {
      const sug = habitSuggestions(s.habits)[i];
      if (!sug) return s;
      const r = applySuggestion(s.habits, sug, newKey(), t.chainTitle);
      return {
        ...s,
        habits: r.habits.map((h) => ({ ...h, id: (h as HabitItem).id ?? null })),
        profile: {
          ...s.profile,
          ...(r.profilePatch?.sleepMinute != null
            ? { sleep: formatHHmm(r.profilePatch.sleepMinute) }
            : {}),
          ...(r.profilePatch?.wakeMinute != null
            ? { wake: formatHHmm(r.profilePatch.wakeMinute) }
            : {}),
        },
      };
    });

  const sleepLen = sleepMinutes(safe(state.profile.sleep) ?? 0, safe(state.profile.wake) ?? 0);
  const sleepHours = Math.round(sleepLen / 6) / 10;

  return (
    <>
      <h2>{t.title}</h2>
      <p className="hint">{t.hint(habits.length)}</p>
      <div className="rows">
        {habits.map((h) =>
          h.chainKey ? (
            <div className="hab" key={h.key}>
              <input
                type="text"
                aria-label={t.name}
                style={{ gridColumn: "1 / 4" }}
                value={h.title}
                onChange={(e) => patch(h.key, { title: e.target.value })}
              />
              <IconButton
                icon={X}
                label={t.del}
                variant="danger"
                onClick={() => setHabits((l) => l.filter((x) => x.key !== h.key))}
              />
              <div className="chainrow">
                <label>
                  {t.chainSleep}{" "}
                  <TimeInput
                    ariaLabel={t.chainSleep}
                    value={state.profile.sleep}
                    onChange={(v) =>
                      setState((s) => ({ ...s, profile: { ...s.profile, sleep: v } }))
                    }
                  />
                </label>
                <span>→</span>
                <label>
                  {t.chainWake}{" "}
                  <TimeInput
                    ariaLabel={t.chainWake}
                    value={state.profile.wake}
                    onChange={(v) =>
                      setState((s) => ({ ...s, profile: { ...s.profile, wake: v } }))
                    }
                  />
                </label>
              </div>
              <span className={sleepLen < MIN_SLEEP_MINUTES ? "err" : "hint"}>
                {sleepLen < MIN_SLEEP_MINUTES ? t.sleepShort(sleepHours) : t.sleepHours(sleepHours)}
              </span>
            </div>
          ) : (
            <div className="hab" key={h.key}>
              <input
                type="text"
                aria-label={t.name}
                value={h.title}
                onChange={(e) => patch(h.key, { title: e.target.value })}
              />
              <TimeInput
                ariaLabel={t.time}
                allowEmpty
                value={h.minute == null ? "" : formatHHmm(h.minute)}
                onChange={(v) => patch(h.key, { minute: v ? parseHHmm(v) : null })}
              />
              <label className="mm dur">
                <input
                  type="number"
                  min={0}
                  max={600}
                  step={5}
                  aria-label={t.duration}
                  value={h.durationMinutes || ""}
                  onChange={(e) =>
                    patch(h.key, {
                      durationMinutes: Math.max(0, Math.round(Number(e.target.value)) || 0),
                    })
                  }
                />
                <em>{webCopy.tasks.minutes}</em>
              </label>
              <IconButton
                icon={X}
                label={t.del}
                variant="danger"
                onClick={() => setHabits((l) => l.filter((x) => x.key !== h.key))}
              />
              <div className="chips" role="group" aria-label={webCopy.week.day}>
                {WEEKDAY_SHORT.map((d, k) => {
                  const on = h.weekdays.includes(k as Weekday);
                  return (
                    <button
                      key={d}
                      type="button"
                      className="chip"
                      aria-pressed={on}
                      onClick={() =>
                        patch(h.key, {
                          weekdays: on
                            ? h.weekdays.filter((x) => x !== k)
                            : [...h.weekdays, k as Weekday].sort(),
                        })
                      }
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          ),
        )}
      </div>

      {suggestions.map((s, i) => (
        <div className="tip" key={`s${i}`}>
          <span>
            {s.type === "chain"
              ? t.chainTip(title(s.sleepKey), title(s.wakeKey))
              : t.nearTip(title(s.firstKey), title(s.secondKey), s.gap)}
          </span>
          <button className="btn small" type="button" onClick={() => merge(i)}>
            {t.merge}
          </button>
        </div>
      ))}
      {late.map((h) => {
        const to = formatHHmm(eveningTimeAfter(h));
        return (
          <div className="tip warn" key={`late-${h.key}`}>
            <span>{t.lateTip(h.title, formatHHmm(h.minute!), state.profile.evening)}</span>
            <button
              className="btn small"
              type="button"
              onClick={() => setState((s) => ({ ...s, profile: { ...s.profile, evening: to } }))}
            >
              {t.moveEvening(to)}
            </button>
          </div>
        );
      })}

      <button
        className="btn small ghost"
        type="button"
        style={{ marginTop: 12 }}
        disabled={full}
        onClick={() =>
          setHabits((l) => [
            ...l,
            {
              key: newKey(),
              id: null,
              title: t.newHabit,
              minute: 20 * 60,
              durationMinutes: 20,
              weekdays: [...ALL_WEEKDAYS],
              chainKey: null,
            },
          ])
        }
      >
        {t.add}
      </button>
      {full && (
        <p className="hint" style={{ marginTop: 6 }}>
          {t.full}
        </p>
      )}

      <TelegramSection state={state} setState={setState} botUsername={botUsername} />
      <ApiKeySection state={state} setState={setState} />
      <AccountSection email={state.email} />
    </>
  );
}

const safe = (v: string) => {
  try {
    return v ? parseHHmm(v) : null;
  } catch {
    return null;
  }
};

const tg = webCopy.telegram;

function TelegramSection({ state, setState, botUsername }: StepProps & { botUsername: string }) {
  const { toast, confirm } = useFeedback();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { linked, code, codeExpiresAt } = state.telegram;
  // A clock in state (not Date.now() during render) so an expired code disappears on its own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  const codeLive = Boolean(code && codeExpiresAt && new Date(codeExpiresAt).getTime() > now);

  // While a code is shown, check every 3 seconds whether the bot has linked it.
  useEffect(() => {
    if (linked || !codeLive) return;
    const timer = setInterval(async () => {
      const r = await telegramStatusAction();
      if (r.ok && r.data.linked) {
        setState((s) => ({ ...s, telegram: { linked: true, code: null, codeExpiresAt: null } }));
        toast(webCopy.feedback.telegramLinked);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [linked, codeLive, setState, toast]);

  return (
    <div className="sub">
      <h2>{tg.title}</h2>
      {linked ? (
        <>
          <p className="status ok">
            <i className="dot" />
            {tg.linked(state.profile.morning)}
          </p>
          <div className="btnrow">
            <button
              className="btn small ghost"
              type="button"
              disabled={pending}
              onClick={async () => {
                const ok = await confirm({
                  title: webCopy.confirm.unlinkTitle,
                  body: webCopy.confirm.unlinkBody,
                  confirmLabel: webCopy.confirm.unlinkOk,
                  cancelLabel: webCopy.confirm.keep,
                  danger: true,
                });
                if (!ok) return;
                start(async () => {
                  await unlinkTelegramAction();
                  setState((s) => ({
                    ...s,
                    telegram: { linked: false, code: null, codeExpiresAt: null },
                  }));
                });
              }}
            >
              {tg.unlink}
            </button>
          </div>
        </>
      ) : codeLive ? (
        <>
          <p className="hint">{tg.code}</p>
          <div className="code">{code}</div>
          <div className="btnrow">
            {botUsername && (
              <a
                className="btn primary small"
                href={`https://t.me/${botUsername}?start=${code}`}
                target="_blank"
                rel="noreferrer"
              >
                {tg.open}
              </a>
            )}
          </div>
          {botUsername && <p className="hint">{tg.manual(botUsername)}</p>}
          <p className="status" style={{ marginTop: 8 }}>
            <i className="dot" />
            {tg.waiting} {tg.expires}
          </p>
        </>
      ) : (
        <>
          <p className="hint">{tg.hint}</p>
          <div className="btnrow">
            <button
              className="btn small"
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await createLinkCodeAction();
                  if (r.ok)
                    setState((s) => ({
                      ...s,
                      telegram: {
                        linked: false,
                        code: r.data.code,
                        codeExpiresAt: r.data.expiresAt,
                      },
                    }));
                  else setError(errorText(r.error));
                })
              }
            >
              {tg.create}
            </button>
          </div>
        </>
      )}
      {error && <p className="err">{error}</p>}
    </div>
  );
}

const ak = webCopy.apiKey;

function ApiKeySection({ state, setState }: StepProps) {
  const { toast } = useFeedback();
  const [provider, setProvider] = useState<KeyProvider>(
    state.apiKey?.baseUrl ? "openai_compatible" : (state.apiKey?.provider ?? "anthropic"),
  );
  const [apiKey, setApiKey] = useState("");
  const [show, setShow] = useState(false);
  const [baseUrl, setBaseUrl] = useState(state.apiKey?.baseUrl ?? "");
  const [model, setModel] = useState(state.apiKey?.model ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="sub">
      <h2>{ak.title}</h2>
      <p className="hint">{ak.hint}</p>
      <p className="hint">{ak.privacy}</p>
      {state.apiKey && (
        <div className="btnrow">
          <span className="status ok">
            <i className="dot" />
            {ak.saved(state.apiKey.last4)}
          </span>
          <button
            className="btn small ghost"
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await deleteApiKeyAction();
                setState((s) => ({ ...s, apiKey: null }));
              })
            }
          >
            {ak.remove}
          </button>
        </div>
      )}
      <div className="grid2">
        <div className="field">
          <label htmlFor="f-provider">{ak.provider}</label>
          <select
            id="f-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as KeyProvider)}
          >
            {(Object.keys(ak.providers) as KeyProvider[]).map((p) => (
              <option key={p} value={p}>
                {ak.providers[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-key">{ak.key}</label>
          <div className="keyrow">
            <input
              id="f-key"
              type={show ? "text" : "password"}
              autoComplete="off"
              value={apiKey}
              placeholder={ak.keyPh}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <button className="btn small" type="button" onClick={() => setShow(!show)}>
              {show ? ak.hide : ak.show}
            </button>
          </div>
        </div>
        {provider === "openai_compatible" && (
          <div className="field full">
            <label htmlFor="f-base">{ak.baseUrl}</label>
            <input
              id="f-base"
              type="url"
              value={baseUrl}
              placeholder={ak.baseUrlPh}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
            <span className="hint">{ak.gatewayWarn}</span>
          </div>
        )}
        <div className="field full">
          <label htmlFor="f-model">{ak.model}</label>
          <input
            id="f-model"
            type="text"
            value={model}
            placeholder={ak.modelPh}
            onChange={(e) => setModel(e.target.value)}
          />
        </div>
      </div>
      <div className="btnrow">
        <button
          className="btn small"
          type="button"
          disabled={pending || apiKey.trim().length < 8}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await saveApiKeyAction({
                provider,
                apiKey,
                baseUrl: provider === "openai_compatible" ? baseUrl : null,
                model: model.trim() || null,
              });
              if (r.ok) {
                setApiKey("");
                setState((s) => ({ ...s, apiKey: r.data }));
                toast(webCopy.feedback.keySaved);
              } else setError(errorText(r.error));
            })
          }
        >
          {pending ? ak.checking : ak.save}
        </button>
        {error && (
          <span className="err" role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

const ac = webCopy.account;

function AccountSection({ email }: { email: string }) {
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="sub">
      <h2>{ac.title}</h2>
      <p className="hint">{ac.signedIn(email)}</p>
      <h3 style={{ marginTop: 16 }}>{ac.deleteTitle}</h3>
      <p className="hint">{ac.deleteHint}</p>
      <div className="btnrow">
        <input
          type="text"
          aria-label={ac.deleteTitle}
          value={confirm}
          placeholder="XÓA"
          style={{ maxWidth: 140 }}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <button
          className="btn small danger"
          type="button"
          disabled={pending || confirm.trim().toUpperCase() !== "XÓA"}
          onClick={() =>
            start(async () => {
              const r = await deleteAllDataAction(confirm);
              if (r && !r.ok) setError(errorText(r.error));
            })
          }
        >
          {ac.deleteBtn}
        </button>
        {error && <span className="err">{error}</span>}
      </div>
    </div>
  );
}
