"use client";
import { useEffect, useRef, useState } from "react";
import { WEEKDAY_LONG, WEEKDAY_SHORT, webCopy } from "@/copy/web";
import { formatHHmm, parseHHmm, type Weekday } from "@/lib/time";
import {
  GRID_END,
  GRID_START,
  blockBox,
  minuteAtOffset,
  moveBlock,
  newBlockAt,
  resizeBlock,
} from "@/lib/week-grid";
import { DEFAULT_HABIT_MINUTES } from "@/planner/free-slots";
import { newKey, type BlockDraft, type Preview } from "./model";
import type { StepProps } from "./setup-app";

const t = webCopy.week;
const HOUR_LABELS = [6, 9, 12, 15, 18, 21];

type Drag =
  | { mode: "move"; key: string; grab: number }
  | { mode: "resize"; key: string }
  | { mode: "tap"; x: number; y: number; day: Weekday; minute: number };

export function WeekStep({
  state,
  setState,
  viewDay,
  setViewDay,
  overlay,
}: StepProps & {
  viewDay: Weekday;
  setViewDay: (d: Weekday) => void;
  overlay: Preview["overlay"];
}) {
  const cols = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<Drag | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const blocks = state.blocks;
  const sel = blocks.find((b) => b.key === selected);

  const setBlocks = (fn: (b: BlockDraft[]) => BlockDraft[]) =>
    setState((s) => ({ ...s, blocks: fn(s.blocks) }));
  const patchBlock = (key: string, fn: (b: BlockDraft) => BlockDraft) =>
    setBlocks((list) => list.map((b) => (b.key === key ? fn(b) : b)));

  const pointAt = (clientX: number, clientY: number) => {
    const rects = cols.current.map((c) => c?.getBoundingClientRect());
    let day = rects.findIndex((r) => r && clientX >= r.left && clientX < r.right);
    if (day < 0) day = rects[0] && clientX < rects[0].left ? 0 : 6;
    const r = rects[day]!;
    return { day: day as Weekday, minute: minuteAtOffset(clientY - r.top) };
  };

  const addAt = (day: Weekday, minute: number) => {
    const block = { ...newBlockAt(day, minute, t.newBlock), key: newKey() };
    setBlocks((list) => [...list, block]);
    setSelected(block.key);
    setFresh(block.key);
    return block.key;
  };

  const remove = (key: string) => {
    setBlocks((list) => list.filter((b) => b.key !== key));
    setSelected(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selected) return;
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      if (e.key === "Escape") setSelected(null);
      else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(tag)
      ) {
        e.preventDefault();
        remove(selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (e.button > 0 || target.closest(".dh")) return;
    if (!target.closest(".col")) return;
    const pt = pointAt(e.clientX, e.clientY);
    const ev = target.closest<HTMLElement>(".ev.block");
    if (ev) {
      const key = ev.dataset.key!;
      const block = blocks.find((b) => b.key === key)!;
      setSelected(key);
      drag.current = target.closest(".handle")
        ? { mode: "resize", key }
        : { mode: "move", key, grab: pt.minute - block.startMinute };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    } else if (e.pointerType === "mouse") {
      drag.current = { mode: "resize", key: addAt(pt.day, pt.minute) };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    } else {
      // Touch: dragging on empty space scrolls the page, so only a tap creates a block.
      drag.current = { mode: "tap", x: e.clientX, y: e.clientY, ...pt };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.mode === "tap") return;
    const pt = pointAt(e.clientX, e.clientY);
    patchBlock(d.key, (b) =>
      d.mode === "resize"
        ? { ...b, ...resizeBlock(b, pt.minute) }
        : { ...b, ...moveBlock(b, pt.day, pt.minute, d.grab) },
    );
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d?.mode === "tap" && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)
      addAt(d.day, d.minute);
  };

  const pos = (start: number, end: number) => {
    const box = blockBox(start, end);
    return { top: box.top, height: box.height };
  };

  return (
    <>
      <h2>{t.title}</h2>
      <p className="hint">{t.hint}</p>
      <h3 style={{ marginTop: 14 }}>{t.viewing(WEEKDAY_LONG[viewDay])}</h3>

      <div
        className="week"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
      >
        <div />
        {WEEKDAY_SHORT.map((d, k) => (
          <button
            key={d}
            type="button"
            className={`dh${k === viewDay ? " sel" : ""}`}
            aria-pressed={k === viewDay}
            aria-label={WEEKDAY_LONG[k]}
            onClick={() => setViewDay(k as Weekday)}
          >
            {d}
          </button>
        ))}
        <div className="hours" aria-hidden="true">
          {HOUR_LABELS.map((h) => (
            <span key={h} style={{ top: (h - 6) * 28 }}>
              {h}h
            </span>
          ))}
        </div>
        {WEEKDAY_SHORT.map((_, k) => (
          <div
            key={k}
            ref={(el) => {
              cols.current[k] = el;
            }}
            className={`col${k === viewDay ? " sel" : ""}`}
          >
            {blocks
              .filter(
                (b) => b.weekday === k && b.endMinute > b.startMinute && b.endMinute > GRID_START,
              )
              .map((b) => (
                <div
                  key={b.key}
                  data-key={b.key}
                  className={`ev block${b.key === selected ? " sel" : ""}${b.key === fresh ? " born" : ""}`}
                  style={pos(b.startMinute, b.endMinute)}
                  onAnimationEnd={() => setFresh(null)}
                >
                  <b>{b.title}</b>
                  <span className="tnum">
                    {formatHHmm(b.startMinute)}–{formatHHmm(Math.min(b.endMinute, GRID_END))}
                  </span>
                  <i className="handle" />
                </div>
              ))}
            {state.habits
              .filter((h) => h.minute != null && h.weekdays.includes(k as Weekday))
              .map((h) => (
                <div
                  key={h.key}
                  className="ev habit"
                  style={pos(h.minute!, h.minute! + (h.durationMinutes || DEFAULT_HABIT_MINUTES))}
                />
              ))}
            {k === viewDay &&
              overlay.map((o) => (
                <div
                  key={o.slot}
                  className={`ev task g${o.goalIndex + 1}`}
                  style={pos(o.startMinute, o.startMinute + o.spanMinutes)}
                >
                  {o.slot}
                </div>
              ))}
          </div>
        ))}
      </div>

      <div className="legend">
        <span>
          <i style={{ background: "var(--block)" }} />
          {t.legendBlock}
        </span>
        <span>
          <i style={{ background: "var(--habit)" }} />
          {t.legendHabit}
        </span>
        <span>
          <i style={{ background: "var(--accent)" }} />
          {t.legendTask}
        </span>
      </div>

      {sel ? (
        <BlockEditor
          block={sel}
          onChange={(b) => patchBlock(sel.key, () => b)}
          onDelete={() => remove(sel.key)}
        />
      ) : (
        <p className="hint" style={{ marginTop: 16 }}>
          {t.editorHint}
        </p>
      )}
      <div className="btnrow">
        <button className="btn small ghost" type="button" onClick={() => addAt(viewDay, 8 * 60)}>
          {t.add}
        </button>
        <span className="hint">{t.count(blocks.length)}</span>
      </div>
    </>
  );
}

/** Keyboard-friendly alternative to dragging (docs/02 §12). */
function BlockEditor({
  block,
  onChange,
  onDelete,
}: {
  block: BlockDraft;
  onChange: (b: BlockDraft) => void;
  onDelete: () => void;
}) {
  const bad = block.endMinute <= block.startMinute;
  const setTime = (field: "startMinute" | "endMinute", v: string) => {
    if (!v) return;
    const m = parseHHmm(v);
    onChange({ ...block, [field]: field === "endMinute" && m === 0 ? 1440 : m });
  };
  return (
    <div className={`row${bad ? " bad" : ""}`}>
      <select
        aria-label={t.day}
        value={block.weekday}
        onChange={(e) => onChange({ ...block, weekday: Number(e.target.value) as Weekday })}
      >
        {WEEKDAY_SHORT.map((d, k) => (
          <option key={d} value={k}>
            {d}
          </option>
        ))}
      </select>
      <input
        aria-label={t.from}
        type="time"
        className="tnum"
        value={formatHHmm(block.startMinute)}
        onChange={(e) => setTime("startMinute", e.target.value)}
      />
      <input
        aria-label={t.to}
        type="time"
        className="tnum"
        value={formatHHmm(block.endMinute % 1440)}
        onChange={(e) => setTime("endMinute", e.target.value)}
      />
      <input
        aria-label={t.name}
        type="text"
        value={block.title}
        onChange={(e) => onChange({ ...block, title: e.target.value })}
      />
      <button className="icon" type="button" aria-label={t.del} onClick={onDelete}>
        ×
      </button>
      {bad && <span className="errmsg">{t.endError}</span>}
    </div>
  );
}
