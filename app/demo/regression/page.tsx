import { RegressionDemo } from "../../regression-demo";

export const dynamic = "force-dynamic";

export default function RegressionDemoPage() {
  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Back to the KAVACH dashboard">
        <span className="brand-mark">K</span><span>KAVACH</span>
      </a>
    </header>
    <section className="workspace-head">
      <div><p className="section-kicker">EXAMPLE PROJECT</p><h1>Bundled Lodash fixture</h1></div>
      <a className="secondary-button" href="/">Back to dashboard</a>
    </section>
    <RegressionDemo />
  </main>;
}
