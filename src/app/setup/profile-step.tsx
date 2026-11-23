"use client";
import { webCopy } from "@/copy/web";
import type { SessionMinutes } from "@/planner/types";
import type { ProfileDraft } from "./model";
import type { StepProps } from "./setup-app";

const t = webCopy.profile;

export function ProfileStep({ state, setState }: StepProps) {
  const p = state.profile;
  const set = (patch: Partial<ProfileDraft>) =>
    setState((s) => ({ ...s, profile: { ...s.profile, ...patch } }));
  const sameTimes = p.wake && p.wake === p.sleep;
  const badFocus =
    (p.focusStart === "") !== (p.focusEnd === "") ||
    (p.focusStart !== "" && p.focusEnd !== "" && p.focusEnd <= p.focusStart);

  return (
    <>
      <h2>{t.title}</h2>
      <p className="hint">{t.hint}</p>
      <div className="grid2">
        <TimeField id="f-wake" label={t.wake} value={p.wake} onChange={(v) => set({ wake: v })} />
        <TimeField
          id="f-sleep"
          label={t.sleep}
          value={p.sleep}
          onChange={(v) => set({ sleep: v })}
          error={sameTimes ? webCopy.errors.same_as_wake : undefined}
        />
        <TimeField
          id="f-morning"
          label={t.morning}
          value={p.morning}
          onChange={(v) => set({ morning: v })}
        />
        <TimeField
          id="f-evening"
          label={t.evening}
          value={p.evening}
          onChange={(v) => set({ evening: v })}
          hint={t.eveningHint}
        />
        <TimeField
          id="f-focus-start"
          label={t.focusStart}
          value={p.focusStart}
          onChange={(v) => set({ focusStart: v })}
          hint={t.focusHint}
          optional
        />
        <TimeField
          id="f-focus-end"
          label={t.focusEnd}
          value={p.focusEnd}
          onChange={(v) => set({ focusEnd: v })}
          error={badFocus ? webCopy.errors.focus_range : undefined}
          optional
        />
        <div className="field">
          <label htmlFor="f-session">{t.session}</label>
          <select
            id="f-session"
            value={p.session}
            onChange={(e) => set({ session: Number(e.target.value) as SessionMinutes })}
          >
            {[25, 50, 90].map((m) => (
              <option key={m} value={m}>
                {t.minutes(m)}
              </option>
            ))}
          </select>
          <span className="hint">{t.sessionHint}</span>
        </div>
        <div className="field">
          <label htmlFor="f-tz">{t.timeZone}</label>
          <select id="f-tz" value={p.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
            {[
              p.timeZone,
              "Asia/Ho_Chi_Minh",
              "Asia/Bangkok",
              "Asia/Tokyo",
              "Europe/London",
              "America/New_York",
            ]
              .filter((z, i, all) => all.indexOf(z) === i)
              .map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
          </select>
        </div>
      </div>
    </>
  );
}

function TimeField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  error?: string;
  optional?: boolean;
}) {
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        type="time"
        className="tnum"
        value={props.value}
        required={!props.optional}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? `${props.id}-err` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.hint && <span className="hint">{props.hint}</span>}
      {props.error && (
        <span className="err" id={`${props.id}-err`}>
          {props.error}
        </span>
      )}
    </div>
  );
}
