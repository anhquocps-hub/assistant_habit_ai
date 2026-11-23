import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { webCopy } from "@/copy/web";
import { DeletedNotice } from "./deleted-notice";

export default function Home() {
  return (
    <div className="page narrow">
      <header className="top">
        <Logo />
        <div className="ttl">
          <h1>{webCopy.appName}</h1>
          <p className="hint">{webCopy.tagline}</p>
        </div>
      </header>
      <section className="card">
        <Suspense>
          <DeletedNotice />
        </Suspense>
        <p>{webCopy.landing.lead}</p>
        <div className="btnrow" style={{ marginTop: 18 }}>
          <Link className="btn primary" href="/setup">
            {webCopy.landing.start}
          </Link>
        </div>
      </section>
    </div>
  );
}
