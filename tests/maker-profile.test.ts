import { readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MakerProfile } from "../app/maker-profile";

describe("maker profile footer preview", () => {
  it("provides accessible GitHub and LinkedIn links in a toggleable preview", () => {
    const markup = renderToStaticMarkup(createElement(MakerProfile));
    expect(markup).toContain("Made by");
    expect(markup).toContain("prakharmsd");
    expect(markup).toContain('href="https://github.com/prakharmsd"');
    expect(markup).toContain('href="https://www.linkedin.com/in/kumar-prakhar-391856202/"');
    expect(markup).toContain('type="checkbox"');
    expect(markup).toContain("Show Prakhar&#x27;s profile links");
    expect(markup).toContain('aria-controls="maker-profile-preview"');
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noreferrer"');
  });

  it("keeps the hover panel connected to its trigger with no pointer gap", async () => {
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    expect(css).toMatch(/\.maker-preview\{[^}]*bottom:100%/);
    expect(css).toContain(".maker-profile:hover .maker-preview");
  });

  it("adds sci-fi hover effects and disables their motion when requested", async () => {
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    expect(css).toContain("@keyframes maker-orbit");
    expect(css).toContain("@keyframes maker-scanline");
    expect(css).toContain(".maker-profile:hover .maker-preview:before");
    const scanlineAnimation = css.slice(css.indexOf("@keyframes maker-scanline"), css.indexOf("@keyframes maker-energy"));
    expect(scanlineAnimation).toContain("background-position");
    expect(scanlineAnimation).not.toContain("translateX");
    const reducedMotionRules = css.slice(css.lastIndexOf("@media(prefers-reduced-motion:reduce)"));
    expect(reducedMotionRules).toContain("animation:none");
  });
});
