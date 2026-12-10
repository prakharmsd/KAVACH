import { access } from "node:fs/promises";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import PDFDocument from "pdfkit";
import { historyDocument, historyMarkdown, type HistoryExportFormat } from "./history-document.ts";
import type { HistoryReport } from "./local-history.ts";

const types = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown; charset=utf-8", json: "application/json; charset=utf-8" };

async function historyPdf(report: HistoryReport) {
  const model = historyDocument(report);
  const pdf = new PDFDocument({ size: "A4", margin: 48, info: { Title: model.title, Creator: "KAVACH" } });
  const directory = process.env.WINDIR ?? "C:/Windows";
  const fontCandidates = [`${directory}/Fonts/arial.ttf`, "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"];
  for (const font of fontCandidates) {
    if (await access(/*turbopackIgnore: true*/ font).then(() => true, () => false)) { pdf.font(font); break; }
  }
  const buffer = new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => parts.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(parts)));
    pdf.on("error", reject);
  });
  pdf.fillColor("#10263b").fontSize(21).text(model.title).moveDown(0.6);
  for (const section of model.sections) {
    if (pdf.y + 48 > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
    pdf.fillColor("#183b56").fontSize(14).text(section.title).moveDown(0.35);
    for (const line of section.lines) pdf.fillColor("#253746").fontSize(10).text(line, { lineGap: 3, paragraphGap: 6 });
    pdf.moveDown(0.6);
  }
  pdf.end();
  return buffer;
}

async function historyWord(report: HistoryReport) {
  const model = historyDocument(report);
  return Packer.toBuffer(new Document({ creator: "KAVACH", title: model.title, sections: [{ children: [
    new Paragraph({ text: model.title, heading: HeadingLevel.TITLE }),
    ...model.sections.flatMap(section => [new Paragraph({ text: section.title, heading: HeadingLevel.HEADING_1 }),
      ...section.lines.flatMap(line => line.split(/\r?\n/).map(text => new Paragraph({ text }))) ]),
  ] }] }));
}

export async function historyDownload(report: HistoryReport, format: HistoryExportFormat) {
  const label = `${report.project}-${report.kind}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
  const data = format === "pdf" ? await historyPdf(report) : format === "docx" ? await historyWord(report)
    : format === "md" ? historyMarkdown(report) : JSON.stringify(report, null, 2) + "\n";
  return { body: typeof data === "string" ? data : Uint8Array.from(data), filename: `kavach-${label || "report"}.${format}`, type: types[format] };
}
