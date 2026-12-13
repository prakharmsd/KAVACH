import { open } from "node:fs/promises";
import path from "node:path";
import { compatibilityCopy, type CompatibilitySummary } from "@/core/compatibility-copy";
import { HistoricalEstimate } from "../../historical-estimate";

export const dynamic = "force-dynamic";

async function savedCliTrial() {
  try {
    const file = await open(path.join(process.cwd(), "reports", "latest-project-test.json"));
    try {
      const [raw, metadata] = await Promise.all([file.readFile("utf8"), file.stat()]);
      const report = JSON.parse(raw) as CompatibilitySummary;
      return { copy: compatibilityCopy(report), savedAt: metadata.mtime.toISOString(),
        historicalEstimate: !report.checkScript || report.checkScript === "test" };
    } finally {
      await file.close();
    }
  } catch (error) {
    return { message: (error as NodeJS.ErrnoException).code === "ENOENT"
      ? "No CLI project test trial has been saved yet."
      : "The saved CLI trial could not be read." };
  }
}

export default async function LatestCliTrialPage() {
  const { copy, savedAt, message, historicalEstimate } = await savedCliTrial();
  return <main className="shell">
    <section className="workspace-head">
      <div><p className="section-kicker">TRIAL HISTORY</p><h1>Latest saved CLI trial</h1></div>
      <a className="secondary-button" href="/">Back to dashboard</a>
    </section>
    <section className="panel project-scan-panel" aria-label="Saved CLI trial result">
      {copy && savedAt ? <>
        <p>{copy.upgrade}</p>
        <p>Saved <time dateTime={savedAt}>{savedAt.slice(0, 19).replace("T", " ")} UTC</time></p>
        {!historicalEstimate && <><h2>{copy.headline}</h2><p>{copy.basis}</p></>}
        <p>{copy.tests}</p>
        {historicalEstimate && <HistoricalEstimate headline={copy.headline} basis={copy.basis} />}
      </> : <p>{message}</p>}
    </section>
  </main>;
}
