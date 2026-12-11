import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compactCandidateDemo, type CandidateDemoEvidence } from "./candidate-demo.ts";

const width = 800;
const height = 420;

export async function saveCandidateReplay(chrome: string, scratch: string, rawReport: unknown) {
  const report = compactCandidateDemo(rawReport);
  if (!report) throw new Error("A complete fixture report is required for offline replay.");
  const recordingId = report.recordedAt.replace(/[^0-9]/g, "");
  const publicFolder = `/demo/candidate-replay/${recordingId}`;
  const frames = await Promise.all([report.baseline, ...report.candidates].map(async run => {
    const runFolder = path.join(scratch, run.version);
    const html = path.join(runFolder, "project-list.html");
    const png = path.join(runFolder, "project-list.png");
    await readFile(html);
    const capture = spawnSync(chrome, ["--headless", "--disable-background-networking", "--disable-component-update",
      "--no-first-run", "--force-device-scale-factor=1", `--user-data-dir=${path.join(runFolder, "chrome")}`,
      `--screenshot=${png}`, `--window-size=${width},${height}`, pathToFileURL(html).href,
    ], { cwd: runFolder, encoding: "utf8", timeout: 45_000, windowsHide: true });
    if (capture.status !== 0) throw new Error(`Could not capture ${run.version}: ${capture.error?.message ?? capture.stderr}`);
    const bytes = await readFile(png);
    if (bytes.length < 25 || !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
      bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) throw new Error("Invalid screenshot output.");
    return { version: run.version, bytes, frame: { src: `${publicFolder}/${run.version}.png`, width, height,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    } };
  }));

  const destination = path.resolve("public", `.${publicFolder}`);
  await mkdir(destination, { recursive: true });
  for (const { version, bytes } of frames) await writeFile(path.join(destination, `${version}.png`), bytes, { flag: "wx" });
  const recording: CandidateDemoEvidence = { ...report, frames: Object.fromEntries(frames.map(({ version, frame }) => [version, frame])) };
  const manifest = path.resolve("fixtures/candidate-demo/replay.json");
  const temporary = `${manifest}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(recording, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, manifest);
  } finally { await unlink(temporary).catch(() => undefined); }
  return manifest;
}
