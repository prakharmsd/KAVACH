import { Guide } from "./guide";
import { KavachFooter } from "../kavach-footer";
import "./guide.css";

export const metadata = {
  title: "Guide | KAVACH",
  description: "Learn how to scan a project, verify an upgrade, and read KAVACH evidence.",
};

export default async function GuidePage({ searchParams }: {
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { mode } = await searchParams;
  return (
    <main className="shell guide-page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span>KAVACH</a>
        <nav className="top-nav" aria-label="Main navigation">
          <a href="/#overview">Overview</a>
          <a href="/#findings">Findings</a>
          <a href="/#upgrade-trial">Bundled demos</a>
          <a className="nav-active" aria-current="page" href="/guide">Guide</a>
        </nav>
      </header>
      <section className="guide-intro">
        <p className="eyebrow"><span className="eyebrow-line" /> KAVACH documentation</p>
        <h1>The KAVACH guide</h1>
        <p>Scan a project, see what an upgrade changes, and learn how to read the evidence before you decide.</p>
        <a className="primary-button" href="/demo/candidates?mode=replay">Try the offline example <span aria-hidden="true">↗</span></a>
      </section>
      <Guide initialMode={mode === "technical" ? "technical" : "simple"} />
      <KavachFooter />
    </main>
  );
}
