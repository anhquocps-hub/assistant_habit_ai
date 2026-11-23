"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { WEEKDAY_LONG, WEEKDAY_SHORT, completenessHintText, webCopy } from "@/copy/web";
import {
  EVENING_HABITS_HEADING,
  EVENING_HEADING,
  NEXT_MORNING_LABEL,
  STATUS_TAGS,
  eveningHabits,
  eveningSummary,
  type EveningItemView,
  type EveningMessageView,
} from "@/copy/evening-message";
import {
  HABITS_HEADING,
  MORNING_HEADING,
  celebration,
  formatDayTitle,
  habitLine,
  habitName,
  itemDetails,
  itemTimeRange,
  type MorningMessageView,
} from "@/copy/morning-message";
import type { CompletenessHint } from "@/lib/completeness";
import { addDaysToDateKey, type Weekday } from "@/lib/time";

const t = webCopy.side;

export function SidePanel({
  meter,
  weekStart,
  weekOffset,
  setWeekOffset,
  viewDay,
  setViewDay,
  view,
  evening,
  colors,
}: {
  meter: { pct: number; hint: CompletenessHint };
  weekStart: string;
  weekOffset: number;
  setWeekOffset: (n: number) => void;
  viewDay: Weekday;
  setViewDay: (d: Weekday) => void;
  view: MorningMessageView;
  evening: EveningMessageView;
  colors: Record<number, number>;
}) {
  const [msg, setMsg] = useState<"morning" | "evening">("morning");
  return (
    <aside className="side" aria-label="Xem trước tin nhắn">
      <div className="meter">
        <svg className="ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle className="ring-bg" cx="22" cy="22" r="18" />
          <circle
            className="ring-fg"
            cx="22"
            cy="22"
            r="18"
            pathLength={100}
            style={{ strokeDashoffset: 100 - meter.pct }}
          />
        </svg>
        <div>
          <div>
            <span className="pct">{meter.pct}%</span> {t.filled}
          </div>
          <div className="hint">{completenessHintText(meter.hint)}</div>
        </div>
      </div>

      <div className="weeknav">
        <IconButton
          icon={ChevronLeft}
          label={t.prevWeek}
          size="sm"
          disabled={weekOffset <= 0}
          onClick={() => setWeekOffset(weekOffset - 1)}
        />
        <span className="lbl">{t.weekLabel(weekOffset, weekStart)}</span>
        <IconButton
          icon={ChevronRight}
          label={t.nextWeek}
          size="sm"
          disabled={weekOffset >= 8}
          onClick={() => setWeekOffset(weekOffset + 1)}
        />
      </div>
      <div className="days" role="group" aria-label={t.dayCap}>
        {WEEKDAY_SHORT.map((d, k) => {
          const date = addDaysToDateKey(weekStart, k);
          const day = Number(date.slice(8, 10));
          return (
            <button
              key={d}
              type="button"
              className={`dc${k === viewDay ? " on" : ""}`}
              aria-pressed={k === viewDay}
              aria-label={`${WEEKDAY_LONG[k]}, ngày ${day}`}
              onClick={() => setViewDay(k as Weekday)}
            >
              <small>{d}</small>
              <span>{day}</span>
            </button>
          );
        })}
      </div>

      <div className="msgtabs" role="group" aria-label={t.whichMessage}>
        {(["morning", "evening"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={msg === m} onClick={() => setMsg(m)}>
            {m === "morning" ? t.morningTab : t.eveningTab}
          </button>
        ))}
      </div>

      {/* Remount on day change so ticks reset and bubbles pop in again. */}
      {msg === "morning" ? (
        <TelegramPreview key={view.dateKey} view={view} colors={colors} />
      ) : (
        <EveningPreview key={`e${evening.dateKey}`} view={evening} colors={colors} />
      )}
      <p className="note">{t.note}</p>
    </aside>
  );
}

/**
 * Drawn as components (fix-ui-plan D) from the same view and text helpers as the bot message,
 * with colour-coded number circles instead of ①②③ (which render badly on Windows).
 */
function TelegramPreview({
  view,
  colors,
}: {
  view: MorningMessageView;
  colors: Record<number, number>;
}) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const allDone = view.items.length > 0 && view.items.every((i) => done.has(i.slot));
  const toggle = (slot: number) => {
    const next = new Set(done);
    if (next.has(slot)) next.delete(slot);
    else next.add(slot);
    setDone(next);
  };

  return (
    <div className="phone">
      <PhoneBar />
      <div className="chat" aria-live="polite">
        {view.items.length === 0 && !view.footer ? (
          <div className="msg">{t.empty}</div>
        ) : (
          <>
            <div className="msg tg-msg">
              <div className="head">
                {MORNING_HEADING} · {formatDayTitle(view.dateKey)}
              </div>
              {view.items.map((item) => {
                const isDone = done.has(item.slot);
                return (
                  <div key={item.slot} className={`tg-item${isDone ? " done" : ""}`}>
                    <span className={`tg-n g${(colors[item.slot] ?? 0) + 1}`}>
                      {isDone ? "✓" : item.slot}
                    </span>
                    <span>
                      <span className="when">{itemTimeRange(item)}</span> ·{" "}
                      <span className="ttl">{item.title}</span>
                    </span>
                    <span className="tg-sub">
                      {item.goalTitle} · {item.reasonText}
                    </span>
                    {itemDetails(item).map((line) => (
                      <span key={line} className="tg-sub">
                        {line}
                      </span>
                    ))}
                  </div>
                );
              })}
              {view.habits.length > 0 && (
                <div className="tg-foot">
                  <b>{HABITS_HEADING}</b>
                  {view.habits.map((h, i) => (
                    <div key={i}>{habitLine(h)}</div>
                  ))}
                </div>
              )}
              {view.footer && <div className="tg-foot">{view.footer}</div>}
              {allDone && <div className="tg-cheer">{celebration(view.items.length)}</div>}
            </div>
            {view.items.length > 0 && (
              <div className="kb">
                {view.items.map((item) => (
                  <button
                    key={item.slot}
                    type="button"
                    aria-pressed={done.has(item.slot)}
                    onClick={() => toggle(item.slot)}
                  >
                    {done.has(item.slot) ? `✓ Việc ${item.slot}` : `Xong việc ${item.slot}`}
                  </button>
                ))}
              </div>
            )}
            {view.items.length > 0 && <p className="note">{t.preview}</p>}
          </>
        )}
      </div>
      {allDone && <Confetti />}
    </div>
  );
}

function PhoneBar() {
  return (
    <div className="bar">
      <div className="avatar">3</div>
      <div>
        <b>{webCopy.appName}</b>
        <small>{t.bot}</small>
      </div>
    </div>
  );
}

type Choice = Exclude<EveningItemView["status"], "pending" | "unknown">;
const CHOICES: { status: Choice; label: string }[] = [
  { status: "done", label: "Xong" },
  { status: "postponed", label: "Hoãn" },
  { status: "dropped", label: "Bỏ" },
];

/** The evening "Chốt ngày" message, from the same view and text helpers as the bot. */
function EveningPreview({
  view,
  colors,
}: {
  view: EveningMessageView;
  colors: Record<number, number>;
}) {
  const [status, setStatus] = useState<Record<number, Choice>>({});
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const items = view.items.map((i) => ({ ...i, status: status[i.slot] ?? i.status }));
  const { evening, nextMorning } = eveningHabits(view);
  const allDone = items.length > 0 && items.every((i) => i.status === "done");
  const choose = (slot: number, c: Choice) =>
    setStatus((s) => {
      const next = { ...s };
      if (next[slot] === c) delete next[slot];
      else next[slot] = c;
      return next;
    });
  const tick = (id: string) =>
    setTicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="phone">
      <PhoneBar />
      <div className="chat" aria-live="polite">
        {items.length === 0 && evening.length === 0 ? (
          <div className="msg">{t.eveningEmpty}</div>
        ) : (
          <>
            <div className="msg tg-msg">
              <div className="head">
                {EVENING_HEADING} · {formatDayTitle(view.dateKey)}
              </div>
              <div>{eveningSummary({ items, locked: false })}</div>
              {items.map((item) => {
                const done = item.status === "done";
                return (
                  <div
                    key={item.slot}
                    className={`tg-item${done || item.status === "dropped" ? " done" : ""}`}
                  >
                    <span className={`tg-n g${(colors[item.slot] ?? 0) + 1}`}>
                      {done ? "✓" : item.slot}
                    </span>
                    <span>
                      <span className="when">{itemTimeRange(item)}</span> ·{" "}
                      <span className="ttl">{item.title}</span>
                    </span>
                    <span className="tg-sub">{STATUS_TAGS[item.status]}</span>
                  </div>
                );
              })}
              {(evening.length > 0 || nextMorning.length > 0) && (
                <div className="tg-foot">
                  {evening.length > 0 && (
                    <div>
                      <b>{EVENING_HABITS_HEADING}:</b>{" "}
                      {evening
                        .map((h) => `${ticked.has(h.habitId) ? "✓ " : ""}${habitName(h)}`)
                        .join(" · ")}
                    </div>
                  )}
                  {nextMorning.length > 0 && (
                    <div>
                      {NEXT_MORNING_LABEL}: {nextMorning.map(habitLine).join(" · ")}
                    </div>
                  )}
                </div>
              )}
              {allDone && <div className="tg-cheer">{celebration(items.length)}</div>}
            </div>
            {items.map((item) => (
              <div key={item.slot} className="kb">
                {CHOICES.map((c) => {
                  const on = item.status === c.status;
                  return (
                    <button
                      key={c.status}
                      type="button"
                      aria-pressed={on}
                      onClick={() => choose(item.slot, c.status)}
                    >
                      {on ? "✓ " : ""}
                      {c.label} việc {item.slot}
                    </button>
                  );
                })}
              </div>
            ))}
            {evening.length > 0 && (
              <div className="kb">
                {evening.map((h) => (
                  <button
                    key={h.habitId}
                    type="button"
                    aria-pressed={ticked.has(h.habitId)}
                    onClick={() => tick(h.habitId)}
                  >
                    {ticked.has(h.habitId) ? "✓ " : ""}
                    {habitName(h)}
                  </button>
                ))}
              </div>
            )}
            <p className="note">{t.eveningPreview}</p>
          </>
        )}
      </div>
      {allDone && <Confetti />}
    </div>
  );
}

const COLORS = ["var(--accent)", "var(--g1)", "var(--g2)", "var(--g3)"];

function Confetti() {
  // Deterministic pieces (no Math.random during render).
  const pieces = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = 90 + ((i * 37) % 140);
    return {
      dx: Math.round(Math.cos(a) * r),
      dy: Math.round(Math.sin(a) * r - 70),
      rot: ((i * 83) % 540) - 270,
      c: COLORS[i % 4],
      d: (i * 23) % 120,
    };
  });
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={
            {
              "--dx": `${p.dx}px`,
              "--dy": `${p.dy}px`,
              "--rot": `${p.rot}deg`,
              "--c": p.c,
              "--d": `${p.d}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
