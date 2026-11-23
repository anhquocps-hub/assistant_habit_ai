"use client";
import { useMemo, useState } from "react";
import { WEEKDAY_LONG, WEEKDAY_SHORT, completenessHintText, webCopy } from "@/copy/web";
import { renderMorningMessage, type MorningMessageView } from "@/copy/morning-message";
import type { CompletenessHint } from "@/lib/completeness";
import { parseCallback } from "@/lib/callback-data";
import { addDaysToDateKey, type Weekday } from "@/lib/time";

const t = webCopy.side;

export function SidePanel({
  meter,
  weekStart,
  viewDay,
  setViewDay,
  view,
}: {
  meter: { pct: number; hint: CompletenessHint };
  weekStart: string;
  viewDay: Weekday;
  setViewDay: (d: Weekday) => void;
  view: MorningMessageView;
}) {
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

      <div className="cap">{t.dayCap}</div>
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

      {/* Remount on day change so ticks reset and bubbles pop in again. */}
      <TelegramPreview key={view.dateKey} view={view} />
      <p className="note">{t.note}</p>
    </aside>
  );
}

/** Uses the real renderMorningMessage, exactly what the bot sends (docs/02 §13). */
function TelegramPreview({ view }: { view: MorningMessageView }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const message = useMemo(
    () =>
      renderMorningMessage({
        ...view,
        items: view.items.map((i) => ({ ...i, done: done.has(i.slot) })),
      }),
    [view, done],
  );
  const allDone = view.items.length > 0 && view.items.every((i) => done.has(i.slot));

  return (
    <div className="phone">
      <div className="bar">
        <div className="avatar">3</div>
        <div>
          <b>{webCopy.appName}</b>
          <small>{t.bot}</small>
        </div>
      </div>
      <div className="chat" aria-live="polite">
        {view.items.length === 0 && !view.footer ? (
          <div className="msg">{t.empty}</div>
        ) : (
          <>
            {/* The renderer escapes all user text; only <b>, <i>, <s> remain. */}
            <div className="msg" dangerouslySetInnerHTML={{ __html: message.html }} />
            {(message.buttons ?? []).map((row, r) => (
              <div className="kb" key={r}>
                {row.map((b) => {
                  const cb = parseCallback(b.data);
                  const pressed = cb ? done.has(cb.slot) : false;
                  return (
                    <button
                      key={b.data}
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => {
                        if (!cb) return;
                        const next = new Set(done);
                        if (cb.action === "done") next.add(cb.slot);
                        else next.delete(cb.slot);
                        setDone(next);
                      }}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            ))}
            {view.items.length > 0 && <p className="note">{t.preview}</p>}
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
