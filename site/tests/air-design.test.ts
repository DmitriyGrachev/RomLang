import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

register("./fixtures/ds-jsx-loader.mjs", import.meta.url);
const [{ Button }, { Panel }, { ProgressSegments }, { FeedbackBar }, { SkyBackdrop }] = await Promise.all([
  import("../app/ds/Button.tsx"),
  import("../app/ds/Panel.tsx"),
  import("../app/ds/ProgressSegments.tsx"),
  import("../app/ds/FeedbackBar.tsx"),
  import("../app/ds/SkyBackdrop.tsx"),
]);

const tokens = readFileSync(new URL("../app/ds/tokens.css", import.meta.url), "utf8");
const noop = () => {};

test("Panel is glass by default and can be solid", () => {
  assert.match(renderToString(createElement(Panel, null, "x")), /data-variant="glass"/);
  assert.match(renderToString(createElement(Panel, { variant: "solid" }, "x")), /data-variant="solid"/);
  assert.match(tokens, /@supports not \(\(backdrop-filter: blur\(1px\)\)/);
});

test("the go button draws a progress ring clamped to 0-1 and has an accessible name", () => {
  const half = renderToString(createElement(Button, { variant: "go", progress: 0.5, "aria-label": "Продолжить урок" }));
  assert.match(half, /data-variant="go"/);
  assert.match(half, /aria-label="Продолжить урок"/);
  const length = 2 * Math.PI * 62;
  assert.match(half, new RegExp(`stroke-dasharray="${(length / 2).toFixed(2)} ${length.toFixed(2)}"`));
  assert.match(renderToString(createElement(Button, { variant: "go", progress: 7 }, "Продолжить")), /stroke-dasharray="389\.56 389\.56"/);
  assert.match(renderToString(createElement(Button, { variant: "go", progress: -1 }, "Продолжить")), /stroke-dasharray="0\.00 389\.56"/);
  const unnamed = renderToString(createElement(Button, { variant: "go", progress: 0.25 }, "Продолжить"));
  assert.match(unnamed, /Продолжить<span[^>]*>, выполнено 25%<\/span>/);
  assert.doesNotMatch(renderToString(createElement(Button, { progress: 0.5 }, "x")), /progress|stroke/);
});

test("ProgressSegments names the theory state", () => {
  const html = renderToString(createElement(ProgressSegments, { steps: ["theory", "current"] }));
  assert.match(html, /data-state="theory"/);
  assert.match(html, /Шаг 1\. Теория/);
  assert.match(tokens, /\.rl-ds-segments \[data-state="theory"\]\s*\{[^}]*var\(--rl-ds-yellow\)/);
});

test("the correct-answer burst is decorative and switched off for reduced motion", () => {
  const ok = renderToString(createElement(FeedbackBar, { state: "ok", onAction: noop }));
  assert.match(ok, /class="rl-ds-burst" aria-hidden="true"/);
  assert.match(ok, /role="status"/);
  assert.doesNotMatch(renderToString(createElement(FeedbackBar, { state: "bad", onAction: noop })), /rl-ds-burst/);
  assert.match(tokens, /\.rl-ds-burst \{ display: none; \}\s*@media \(prefers-reduced-motion: no-preference\)/);
});

test("SkyBackdrop is hidden from assistive technology and ignores the pointer", () => {
  assert.match(renderToString(createElement(SkyBackdrop)), /aria-hidden="true"/);
  assert.match(tokens, /\.rl-ds-sky\s*\{[^}]*pointer-events: none/);
});

test("every Air token exists in the light, system-dark and explicit-dark palettes", () => {
  const palettes = [...tokens.matchAll(/\{([^{}]*--rl-ds-scheme:\s*(?:light|dark);[^{}]*)\}/g)].map(match => match[1]);
  assert.equal(palettes.length, 3);
  for (const palette of palettes) {
    for (const name of [
      "bg", "surface", "glass", "glass-line", "sunken", "line", "line-2", "ink", "ink-2", "ink-3", "blue", "blue-ink", "blue-soft",
      "yellow", "yellow-soft", "red", "red-soft", "green", "green-soft", "amber", "amber-soft", "sky-1", "sky-2", "sky-3", "shadow",
    ]) assert.match(palette, new RegExp(`--rl-ds-${name}:`), name);
  }
  const root = tokens.match(/:root \{([^}]*)\}/)?.[1] ?? "";
  for (const name of ["ui: Onest", "ro: Fraunces", "display: Unbounded", "radius-l: 28px", "radius-m: 16px", "radius-s: 10px"]) {
    assert.ok(root.includes(`--rl-ds-${name}`), name);
  }
});

test("local fonts cover Romanian letters and nothing is requested from outside", () => {
  const fonts = readFileSync(new URL("../app/ds/fonts.css", import.meta.url), "utf8");
  assert.doesNotMatch(fonts, /https?:/);
  assert.equal(fonts.match(/font-display: swap/g)?.length, fonts.match(/@font-face/g)?.length);
  assert.match(fonts, /font-family: "Fraunces";[^}]*fraunces-latin-ext\.woff2[^}]*U\+0100-02BA/);
});

function luminance(hex: string) {
  const [r, g, b] = [0, 2, 4].map(start => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("body text on glass over every sky patch keeps 4.5:1 in both themes", () => {
  const palettes = [...tokens.matchAll(/\{([^{}]*--rl-ds-scheme:\s*(light|dark);[^{}]*)\}/g)];
  assert.deepEqual(palettes.map(match => match[2]), ["light", "dark", "dark"]);
  for (const [, palette, theme] of palettes) {
    const hex = (name: string) => palette.match(new RegExp(`--rl-ds-${name}:\\s*#([0-9a-fA-F]{6});`))?.[1] ?? assert.fail(name);
    const rgb = (value: string) => [0, 2, 4].map(start => parseInt(value.slice(start, start + 2), 16));
    const glass = palette.match(/--rl-ds-glass:\s*rgb\((\d+) (\d+) (\d+) \/ \.(\d+)\)/);
    assert.ok(glass, "glass");
    const alpha = Number(`0.${glass[4]}`);
    for (const ground of ["bg", "sky-1", "sky-2", "sky-3"]) {
      const base = rgb(hex(ground));
      const composite = [glass[1], glass[2], glass[3]].map((channel, index) => Number(channel) * alpha + base[index] * (1 - alpha));
      const backdrop = luminance(composite.map(value => Math.round(value).toString(16).padStart(2, "0")).join(""));
      for (const ink of ["ink", "ink-2", "blue", "green-text", "red-text", "amber-text"]) {
        const foreground = luminance(hex(ink));
        const contrast = (Math.max(foreground, backdrop) + 0.05) / (Math.min(foreground, backdrop) + 0.05);
        assert.ok(contrast >= 4.5, `${theme} ${ink} on glass over ${ground}: ${contrast.toFixed(2)}`);
      }
    }
  }
});
