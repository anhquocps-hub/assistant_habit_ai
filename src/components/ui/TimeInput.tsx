"use client";
import { useState } from "react";
import { parseLooseTime, stepTime } from "@/lib/time-input";

/**
 * 24-hour time box ("18:00", never AM/PM). Accepts "18", "1800", "930"; ↑/↓ move by 5 minutes.
 * Reports a value only when it is a valid HH:mm (or "" when `allowEmpty`).
 */
export function TimeInput({
  id,
  value,
  onChange,
  ariaLabel,
  allowEmpty = false,
  invalid = false,
  describedBy,
  className = "",
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  ariaLabel?: string;
  allowEmpty?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}) {
  // Local text while typing; follows the parent value whenever it changes from outside.
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  const [bad, setBad] = useState(false);
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
    setBad(false);
  }

  const commit = (raw: string) => {
    const parsed = parseLooseTime(raw);
    if (parsed === null || (parsed === "" && !allowEmpty)) {
      setBad(true);
      return;
    }
    setBad(false);
    setText(parsed);
    if (parsed !== value) {
      setLastValue(parsed);
      onChange(parsed);
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder={allowEmpty ? "--:--" : "hh:mm"}
      className={`time-input tnum ${className}`}
      aria-label={ariaLabel}
      aria-invalid={bad || invalid || undefined}
      aria-describedby={describedBy}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d:.h]/gi, "");
        setText(raw);
        // Live update once it is a complete time, so the preview follows while typing.
        if (/^\d{2}:\d{2}$/.test(raw)) {
          const parsed = parseLooseTime(raw);
          if (parsed) {
            setBad(false);
            setLastValue(parsed);
            onChange(parsed);
          }
        }
      }}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const next = stepTime(text, e.key === "ArrowUp" ? 5 : -5);
          setText(next);
          setBad(false);
          setLastValue(next);
          onChange(next);
        } else if (e.key === "Enter") {
          commit((e.target as HTMLInputElement).value);
        }
      }}
    />
  );
}
