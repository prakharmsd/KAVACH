"use client";

import { useState, type CSSProperties } from "react";
import Image from "next/image";
import { topics } from "./topics";

type Marker = { x: number; y: number; label: string; detail: string; left?: boolean };
type Figure = { file: string; width: number; height: number; caption: string; markers: Marker[] };

const figures: Partial<Record<string, Figure>> = {
  scan: {
    file: "scan", width: 962, height: 228, caption: "Dashboard scan form",
    markers: [
      { x: 18, y: 13, label: "Choose input type", detail: "Switch between a single dependency file and a project folder." },
      { x: 25, y: 52, label: "Select input", detail: "Choose your file or folder. If the folder contains several supported files, pick the one you want to scan." },
      { x: 91, y: 88, label: "Run the scan", detail: "Start a read-only dependency scan and open the saved result.", left: true },
    ],
  },
  advisories: {
    file: "scan", width: 962, height: 228, caption: "Advisory options on the scan form",
    markers: [
      { x: 37, y: 68, label: "Go offline archive", detail: "Select this for a Go scan using a downloaded OSV archive.", left: true },
      { x: 83, y: 89, label: "Refresh advisory data", detail: "Refresh the local advisory data for coordinates in the selected file.", left: true },
    ],
  },
  findings: {
    file: "findings", width: 389, height: 417, caption: "Findings report from a sample scan",
    markers: [
      { x: 26, y: 36, label: "Report view", detail: "Switch the same findings between Simple, Detailed, and Technical views." },
      { x: 82, y: 36, label: "Export PR draft", detail: "Download a reviewable write-up of findings and proposed changes.", left: true },
      { x: 13, y: 69, label: "Affected dependency", detail: "Read the installed version and advisory before selecting an upgrade." },
    ],
  },
  verdict: {
    file: "verdict", width: 904, height: 277, caption: "Verdict from the bundled offline replay",
    markers: [
      { x: 26, y: 46, label: "Before", detail: "The same named check ran on the baseline." },
      { x: 74, y: 46, label: "After", detail: "KAVACH records the result of that check on the candidate." },
      { x: 50, y: 69, label: "Verdict", detail: "Read the reason below the verdict to see which outcome drove the decision." },
    ],
  },
  "trial-shortcuts": {
    file: "trial-shortcuts", width: 562, height: 498, caption: "Dashboard trial shortcuts and bundled examples",
    markers: [
      { x: 54, y: 7, label: "Deployment smoke evidence", detail: "See the saved baseline and candidate HTTP results side by side." },
      { x: 46, y: 25, label: "View saved CLI trial", detail: "Open the latest saved command-line project trial, or see whether one still needs to be run." },
      { x: 44, y: 69, label: "Pick an upgrade", detail: "Choose a bundled candidate and reveal its before-and-after project check and verdict." },
      { x: 86, y: 69, label: "Open upgrade demo", detail: "Open the recorded controlled upgrade, including the checks and proposed dependency changes.", left: true },
      { x: 54, y: 85, label: "Open regression demo", detail: "Open the recorded example where a baseline project check passed and the upgraded fixture failed." },
    ],
  },
  compare: {
    file: "candidate", width: 904, height: 193, caption: "Candidate picker from the bundled offline replay",
    markers: [
      { x: 26, y: 66, label: "First candidate", detail: "Select a version to reveal its project check and verdict." },
      { x: 74, y: 66, label: "Second candidate", detail: "Compare the alternative against the same baseline." },
    ],
  },
  history: {
    file: "history", width: 224, height: 54, caption: "Local History view switcher",
    markers: [
      { x: 30, y: 50, label: "All saved results", detail: "Browse scans and trials grouped by project." },
      { x: 76, y: 50, label: "Recent scans", detail: "Jump to the latest saved dependency scans." },
    ],
  },
};

function AnnotatedFigure({ figure }: { figure: Figure }) {
  const [active, setActive] = useState(0);
  return (
    <figure className="guide-figure">
      <div className="guide-frame" style={{ maxWidth: figure.width }}>
        <Image src={`/guide/${figure.file}.png`} width={figure.width} height={figure.height}
          sizes="(max-width: 800px) 95vw, 850px" alt={figure.caption} />
        {figure.markers.map((marker, index) => (
          <button key={marker.label} type="button" className="guide-pin" data-left={marker.left || undefined}
            style={{ "--pin-x": `${marker.x}%`, "--pin-y": `${marker.y}%` } as CSSProperties}
            aria-label={`${index + 1}. ${marker.label}`} aria-pressed={active === index}
            onClick={() => setActive(index)}>{index + 1}</button>
        ))}
      </div>
      <figcaption>
        <span>{figure.caption}</span>
        <ol>
          {figure.markers.map((marker, index) => (
            <li key={marker.label} data-active={active === index}><strong>{marker.label}.</strong> {marker.detail}</li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}

const quickStart = [
  { id: "scan", title: "Scan your project" },
  { id: "findings", title: "Review the findings" },
  { id: "trial", title: "Verify an upgrade" },
  { id: "history", title: "Save the evidence" },
];

const nextSteps = [
  { result: "Scan incomplete", action: "Check which advisory source or package versions could not be verified.", anchor: "advisories" },
  { result: "Advisory remains after upgrade", action: "Check the installed version and whether another dependency still brings in the affected package.", anchor: "advisory-remains" },
  { result: "Regression detected", action: "Open the first failed check and compare it with the passing baseline.", anchor: "sign-in-regression" },
  { result: "Ready for review", action: "Review the advisory changes, which checks ran, and the dependency diff before merging.", anchor: "verdict" },
];

export function Guide({ initialMode }: { initialMode: "simple" | "technical" }) {
  const [mode, setMode] = useState(initialMode);
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = topics.filter(topic => {
    const examples = topic.examples?.flatMap(example => [example.title, example.simple, example.technical]) ?? [];
    const files = topic.files?.flatMap(file => [file.manager, ...file.names, file.technical]) ?? [];
    const searchable = [topic.title, topic.keywords, ...topic.simple, ...topic.technical, ...examples, ...files].join(" ").toLowerCase();
    return words.every(word => searchable.includes(word));
  });

  return (
    <>
      {!words.length && <nav className="guide-quick" aria-label="Quick start">
        {quickStart.map((step, index) => <a key={step.id} href={`#${step.id}`}>
          <span aria-hidden="true">{index + 1}</span>{step.title}<b aria-hidden="true">↘</b>
        </a>)}
      </nav>}
      {!words.length && <section className="panel guide-next" aria-labelledby="guide-next-title">
        <h2 id="guide-next-title">What should I do next?</h2>
        <table className="guide-file-table">
          <thead><tr><th scope="col">What you see</th><th scope="col">What to do next</th><th scope="col">Explanation</th></tr></thead>
          <tbody>{nextSteps.map(step => <tr key={step.result}>
            <th scope="row">{step.result}</th>
            <td>{step.action}</td>
            <td><div className="guide-next-links">
              <a href={`/guide?mode=simple#${step.anchor}`}>Simple</a>
              <a href={`/guide?mode=technical#${step.anchor}`}>Technical</a>
            </div></td>
          </tr>)}</tbody>
        </table>
      </section>}
      <div className="guide-layout">
        <aside className="guide-tools">
          <div className="panel guide-controls">
            <label htmlFor="guide-search">Search the guide</label>
            <div className="guide-search">
              <input id="guide-search" type="search" placeholder="Try “offline” or “Docker”" value={query}
                onChange={event => setQuery(event.target.value)} />
              {query && <button type="button" className="secondary-button" onClick={() => setQuery("")}>Clear search</button>}
            </div>
            <div className="guide-mode" role="group" aria-label="Explanation level">
              <button type="button" aria-pressed={mode === "simple"} onClick={() => setMode("simple")}>Simple</button>
              <button type="button" aria-pressed={mode === "technical"} onClick={() => setMode("technical")}>Technical</button>
            </div>
            <nav className="guide-toc" aria-label="Guide topics">
              {shown.map(topic => <a key={topic.id} href={`#${topic.id}`}>{topic.title}</a>)}
            </nav>
            <p className="guide-result-count" role="status">{shown.length ? `${shown.length} ${shown.length === 1 ? "topic" : "topics"}` : "No matching topics."}</p>
          </div>
        </aside>
        <div className="guide-topics">
          {shown.map(topic => {
            const figure = figures[topic.id];
            return (
              <section className="panel guide-topic" key={topic.id} id={topic.id} aria-labelledby={`guide-${topic.id}`}>
                <h2 id={`guide-${topic.id}`}>{topic.title}</h2>
                {topic[mode].map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                {topic.examples && <div className="guide-examples">
                  {topic.examples.map(example => <article key={example.id} id={example.id}>
                    <h3>{example.title}</h3>
                    <p>{example[mode]}</p>
                  </article>)}
                </div>}
                {topic.files && <table className="guide-file-table">
                  <caption>Supported scan inputs</caption>
                  <thead><tr><th scope="col">Package manager</th><th scope="col">File to select</th></tr></thead>
                  <tbody>{topic.files.map(file => <tr key={file.manager}>
                    <th scope="row">{file.manager}</th>
                    <td>
                      <ul>{file.names.map(name => <li key={name}><code>{name}</code></li>)}</ul>
                      {mode === "technical" && <p>{file.technical}</p>}
                    </td>
                  </tr>)}</tbody>
                </table>}
                {figure && <AnnotatedFigure figure={figure} />}
                {topic.link && <a className="guide-topic-link" href={topic.link.href}>{topic.link.label} <span aria-hidden="true">↗</span></a>}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
