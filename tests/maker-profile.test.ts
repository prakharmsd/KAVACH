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
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('class="maker-hud-overlay"');
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noreferrer"');
  });

  it("closes a pinned preview on outside pointer input or Escape", async () => {
    const component = await readFile(path.join(process.cwd(), "app", "maker-profile.tsx"), "utf8");
    expect(component).toContain('document.addEventListener("pointerdown", closeOnOutside)');
    expect(component).toContain('!profileRef.current.contains(event.target as Node)');
    expect(component).toContain('document.addEventListener("keydown", closeOnEscape)');
    expect(component).toContain('event.key === "Escape"');
  });

  it("keeps the hover panel connected to its trigger with no pointer gap", async () => {
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    expect(css).toMatch(/\.maker-preview\{[^}]*bottom:100%/);
    expect(css).toContain(".maker-profile:hover .maker-preview");
  });

  it("traces the card edge and respects the clicked toggle state", async () => {
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    expect(css).toContain("@keyframes maker-orbit");
    expect(css).toContain("@keyframes maker-reactor-pulse");
    expect(css).toContain("@keyframes maker-edge-trace");
    expect(css).toContain("@keyframes maker-hud-sweep");
    expect(css).toContain(".maker-profile:hover .maker-preview:before");
    expect(css).toContain(".maker-toggle:checked~.maker-preview");
    const edgeAnimation = css.slice(css.indexOf("@keyframes maker-edge-trace"), css.indexOf("@keyframes maker-energy"));
    expect(edgeAnimation).toContain("--maker-edge-angle");
    expect(css).toContain("conic-gradient(from var(--maker-edge-angle,0deg)");
    expect(css).toContain("var(--amber)");
    expect(css).toContain("mask-composite:exclude");
    const reducedMotionRules = css.slice(css.lastIndexOf("@media(prefers-reduced-motion:reduce)"));
    expect(reducedMotionRules).toContain("animation:none");
  });

  it("plays a decorative ignition before hover reveal and leaves click and reduced motion immediate", async () => {
    const markup = renderToStaticMarkup(createElement(MakerProfile));
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    expect(markup).toContain('class="maker-ignition" aria-hidden="true"');
    expect(css).toContain("--maker-ignition-duration: 1000ms");
    expect(css).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(css).toMatch(/\.maker-toggle:not\(:checked\) ~ \.maker-preview\s*\{\s*transition-delay: var\(--maker-ignition-duration\)/);
    expect(css).toContain("animation: maker-ignition var(--maker-ignition-duration)");
  });

  it("highlights both links without translating their hit areas", async () => {
    const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
    const highlight = css.match(/\.maker-preview>a:hover,\s*\.maker-preview>a:focus-visible\s*\{([^}]+)\}/)?.[1];
    expect(highlight).toContain("background-color:");
    expect(highlight).not.toContain("transform:");
    expect(css).toMatch(/\.maker-preview>a:focus-visible\s*\{[^}]*outline:/);
  });
});
