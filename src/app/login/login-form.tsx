"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { webCopy } from "@/copy/web";
import { sendMagicLinkAction } from "./actions";

const t = webCopy.login;

/** Supabase refuses a second link to the same email within ~60s; every send also uses up the hourly quota. */
const COOLDOWN_SECONDS = 60;

/** A countdown in whole seconds: `start()` sets it to COOLDOWN_SECONDS, then it ticks down to 0. */
function useCooldown(): [number, () => void] {
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft]);
  return [secondsLeft, () => setSecondsLeft(COOLDOWN_SECONDS)];
}

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    params.get("error") === "link" ? t.errors.link : null,
  );
  const [secondsLeft, startCooldown] = useCooldown();
  const [pending, startTransition] = useTransition();

  function send(address: string) {
    if (pending || secondsLeft > 0) return;
    setError(null);
    startTransition(async () => {
      const result = await sendMagicLinkAction(address);
      // A sent link and a "too many requests" refusal both mean: wait before trying again.
      if (result.ok || result.error === "rate") startCooldown();
      if (result.ok) setSentTo(address.trim().toLowerCase());
      else setError(t.errors[result.error]);
    });
  }

  const sendLabel = pending ? t.sending : secondsLeft > 0 ? t.sendIn(secondsLeft) : null;

  if (sentTo) {
    return (
      <div style={{ marginTop: 16 }} role="status">
        <p className="ok-msg">{t.sent(sentTo)}</p>
        <p className="hint" style={{ marginTop: 6 }}>
          {t.spam}
        </p>
        {error && (
          <p className="err" role="alert" style={{ marginTop: 6 }}>
            {error}
          </p>
        )}
        <div className="btnrow">
          <button
            className="btn small"
            type="button"
            disabled={pending || secondsLeft > 0}
            onClick={() => send(sentTo)}
          >
            {sendLabel ?? t.resend}
          </button>
          <button className="btn small ghost" type="button" onClick={() => setSentTo(null)}>
            {t.again}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      style={{ marginTop: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        send(email);
      }}
    >
      <div className="field">
        <label htmlFor="login-email">{t.email}</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          aria-invalid={error ? true : undefined}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ban@example.com"
        />
        {error && (
          <span className="err" role="alert">
            {error}
          </span>
        )}
      </div>
      <div className="btnrow" style={{ marginTop: 16 }}>
        <button className="btn primary" type="submit" disabled={pending || secondsLeft > 0}>
          {sendLabel ?? t.send}
        </button>
      </div>
    </form>
  );
}
