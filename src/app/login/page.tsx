import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { webCopy } from "@/copy/web";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <div className="page narrow">
      <header className="top">
        <Logo />
        <div className="ttl">
          <h1>{webCopy.appName}</h1>
          <p className="hint">{webCopy.tagline}</p>
        </div>
      </header>
      <section className="card enter">
        <h2>{webCopy.login.title}</h2>
        <p className="hint">{webCopy.login.hint}</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </section>
    </div>
  );
}
