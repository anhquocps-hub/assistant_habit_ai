"use client";
import { useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { webCopy } from "@/copy/web";
import { sendMagicLinkAction } from "./actions";

const t = webCopy.login;

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    params.get("error") === "link" ? t.errors.link : null,
  );
  const [pending, startTransition] = useTransition();

  if (sentTo) {
    return (
      <div style={{ marginTop: 16 }} role="status">
        <p className="ok-msg">{t.sent(sentTo)}</p>
        <p className="hint" style={{ marginTop: 6 }}>
          {t.spam}
        </p>
        <div className="btnrow">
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
        setError(null);
        startTransition(async () => {
          const result = await sendMagicLinkAction(email);
          if (result.ok) setSentTo(email.trim().toLowerCase());
          else setError(t.errors[result.error]);
        });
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
        <button className="btn primary" type="submit" disabled={pending}>
          {pending ? t.sending : t.send}
        </button>
      </div>
    </form>
  );
}
