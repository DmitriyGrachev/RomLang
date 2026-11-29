import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { choiceShortcut, insertAtSelection, isLessonShortcut } from "../lib/course/ds-keyboard.ts";

// Node strips TypeScript in tests. The loader compiles JSX in the components under test.
register("./fixtures/ds-jsx-loader.mjs", import.meta.url);
const [
  { Button },
  { ChoiceOptions },
  { DrawerPanel },
  { FeedbackBar },
  { LessonShell },
  { Panel },
  { ProgressSegments },
  { RomanianText },
  { SayButton, speechPlan },
  { TypedAnswer },
  { WordBank },
] = await Promise.all([
  import("../app/ds/Button.tsx"),
  import("../app/ds/ChoiceOptions.tsx"),
  import("../app/ds/DrawerPanel.tsx"),
  import("../app/ds/FeedbackBar.tsx"),
  import("../app/ds/LessonShell.tsx"),
  import("../app/ds/Panel.tsx"),
  import("../app/ds/ProgressSegments.tsx"),
  import("../app/ds/RomanianText.tsx"),
  import("../app/ds/SayButton.tsx"),
  import("../app/ds/TypedAnswer.tsx"),
  import("../app/ds/WordBank.tsx"),
]);

const noop = () => {};

test("Button uses native button semantics with a safe default type", () => {
  const html = renderToString(createElement(Button, { variant: "primary", disabled: true }, "Дальше"));
  assert.match(html, /<button disabled="" type="button"/);
  assert.match(html, /data-variant="primary"/);
});

test("Panel preserves supported ARIA props", () => {
  const html = renderToString(createElement(Panel, { role: "region", "aria-label": "Теория" }));
  assert.match(html, /role="region" aria-label="Теория"/);
  assert.match(html, /class="rl-ds-panel"/);
});

test("RomanianText marks its language for assistive technology", () => {
  const html = renderToString(createElement(RomanianText, null, "Mulțumesc"));
  assert.match(html, /<span lang="ro" class="rl-ds-ro">Mulțumesc/);
});

test("SayButton names its icon button and provides a fallback live region", () => {
  const html = renderToString(createElement(SayButton, { text: "Bună", label: "Послушать пример" }));
  assert.match(html, /aria-label="Послушать пример"/);
  assert.match(html, /<svg[^>]+aria-hidden="true"/);
  assert.match(html, /<span role="status"><\/span>/);

  const externalFallback = renderToString(createElement(SayButton, { text: "Bună", onFallback: noop }));
  assert.doesNotMatch(externalFallback, /role="status"/);
});

test("SayButton reports a missing Romanian voice even when voices loaded before mount", () => {
  // Voices already loaded (no voiceschanged seen by this button) and none is Romanian.
  assert.equal(speechPlan([{ lang: "en-US" }, { lang: "ru-RU" }], false), "missing-voice");
  assert.equal(speechPlan([{ lang: "en-US" }], true), "missing-voice");
  // Nothing loaded yet: speak with lang ro-RO and decide after voiceschanged.
  assert.equal(speechPlan([], false), "speak-and-wait");
  assert.equal(speechPlan([{ lang: "ro-RO" }], false), "speak");
  assert.equal(speechPlan([{ lang: "ro_RO" }, { lang: "en-GB" }], true), "speak");
});

test("ProgressSegments announces the current step and earlier verdicts", () => {
  const html = renderToString(createElement(ProgressSegments, { steps: ["ok", "bad", "warn", "current"] }));
  assert.match(html, /<ol[^>]+aria-label="Ход урока"/);
  assert.match(html, /data-state="current" aria-current="step"/);
  for (const label of ["Шаг 1. Верно", "Шаг 2. Неверно", "Шаг 3. Не хватает диакритики"]) {
    assert.ok(html.includes(label));
  }
});

test("FeedbackBar renders its action in every state and announces verdict text", () => {
  const idle = renderToString(createElement(FeedbackBar, { state: "idle", disabled: true, onAction: noop }));
  assert.match(idle, /data-state="idle"/);
  assert.match(idle, /<button[^>]+disabled=""[^>]*>Проверить/);
  assert.doesNotMatch(idle, /data-verdict-action/);

  for (const [state, title] of [["ok", "Верно"], ["bad", "Неверно"], ["warn", "Почти — не хватает диакритики"]] as const) {
    const html = renderToString(createElement(FeedbackBar, { state, body: "Причина", onAction: noop }));
    assert.ok(html.includes(`data-state="${state}"`));
    assert.ok(html.includes(`role="status">${title}</div>Причина`));
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /<button[^>]+data-verdict-action=""[^>]*>Дальше/);
    assert.doesNotMatch(html, /disabled=""/);
  }
});

test("ChoiceOptions exposes numbered shortcuts and marks checked responses", () => {
  const props = { options: ["Salut", "Bună", "Pa", "Noapte bună", "Bine"], selectedIndex: 0, onSelect: noop };
  const html = renderToString(createElement(ChoiceOptions, props));
  assert.match(html, /role="group" aria-label="Варианты ответа"/);
  assert.match(html, /aria-pressed="true" aria-keyshortcuts="1"/);
  assert.match(html, /aria-keyshortcuts="4"/);
  assert.doesNotMatch(html, /aria-keyshortcuts="5"/);
  assert.match(html, /lang="ro"/);

  const checked = renderToString(createElement(ChoiceOptions, { ...props, correctIndex: 1, romanian: false }));
  assert.match(checked, /data-mark="wrong" disabled=""/);
  assert.match(checked, /data-mark="right" disabled=""/);
  assert.match(checked, /Правильный ответ/);
  assert.match(checked, /Неверный ответ/);
  assert.doesNotMatch(checked, /aria-keyshortcuts|lang="ro"/);
});

test("TypedAnswer renders all five diacritics and marks a checked invalid answer", () => {
  const html = renderToString(createElement(TypedAnswer, {
    value: "Buna", onChange: noop, invalid: true, readOnly: true,
  }));
  assert.match(html, /<input[^>]+data-autofocus=""/);
  assert.match(html, /<input[^>]+readOnly=""[^>]+lang="ro"[^>]+aria-label="Ваш ответ"[^>]+aria-invalid="true"/);
  assert.match(html, /role="group" aria-label="Румынские буквы"/);
  for (const character of ["ă", "â", "î", "ș", "ț"]) {
    assert.match(html, new RegExp(`<button[^>]+disabled=""[^>]*>${character}</button>`));
  }
});

test("WordBank labels both groups and uses indices for repeated words", () => {
  const props = { tokens: ["da", "da"], selectedIndices: [1], onChange: noop };
  const html = renderToString(createElement(WordBank, props));
  assert.match(html, /aria-label="Собранная фраза"/);
  assert.match(html, /aria-label="Убрать «da»"/);
  assert.match(html, /aria-label="Слова для фразы"/);
  assert.match(html, /data-token-index="1" aria-disabled="true"/);
  assert.doesNotMatch(html, /data-token-index="0" aria-disabled="true"/);

  const checked = renderToString(createElement(WordBank, { ...props, checked: true }));
  assert.equal(checked.match(/ disabled=""/g)?.length, 3);
});

test("LessonShell renders a named dialog with its action outside the scrolling stage", () => {
  const html = renderToString(createElement(LessonShell, {
    title: "Знакомство", stepKey: "intro", steps: ["current"], onClose: noop,
    feedback: { state: "idle", disabled: true, onAction: noop },
  }, "Теория"));
  assert.match(html, /<dialog[^>]+aria-label="Знакомство" aria-modal="true"/);
  assert.match(html, /aria-label="Выйти из урока"/);
  assert.match(html, /class="rl-ds-step">Теория<\/div><\/div><footer class="rl-ds-feedback"/);
});

test("DrawerPanel renders a dialog labelled by the article heading", () => {
  const html = renderToString(createElement(DrawerPanel, {
    open: false, title: "Полное объяснение", onClose: noop,
  }, "Значение"));
  const titleId = html.match(/aria-labelledby="([^"]+)"/)?.[1];
  assert.ok(titleId);
  assert.ok(html.includes(`<h2 id="${titleId}">Полное объяснение</h2>`));
  assert.match(html, /<dialog[^>]+aria-modal="true"/);
  assert.doesNotMatch(html, / open=""/);
  assert.match(html, /aria-label="Закрыть учебник"/);
  assert.match(html, /<article[^>]*>Значение/);
});

test("Drawer shadow and backdrop use tokens in all theme modes", () => {
  const css = readFileSync(new URL("../app/ds/tokens.css", import.meta.url), "utf8");
  for (const selector of [':root, [data-theme="light"]', ':root:not([data-theme="light"])', '[data-theme="dark"]']) {
    const block = css.split(`${selector} {`)[1]?.split("}")[0];
    assert.ok(block, selector);
    assert.match(block, /--rl-ds-drawer-shadow:\s*[^;]+;/);
    assert.match(block, /--rl-ds-drawer-backdrop:\s*[^;]+;/);
  }
  assert.match(css, /\.rl-ds-drawer\s*\{[^}]*box-shadow: var\(--rl-ds-drawer-shadow\)/);
  assert.match(css, /\.rl-ds-drawer::backdrop\s*\{[^}]*background: var\(--rl-ds-drawer-backdrop\)/);
});

function keyboardEvent(key: string, overrides: Partial<KeyboardEvent> = {}) {
  return {
    key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
    repeat: false, isComposing: false, keyCode: 0, defaultPrevented: false, ...overrides,
  };
}

test("Keyboard shortcut handling ignores modifiers, repeats, IME and consumed events", () => {
  assert.equal(isLessonShortcut(keyboardEvent("Enter")), true);
  for (const flag of ["altKey", "ctrlKey", "metaKey", "shiftKey", "repeat", "isComposing", "defaultPrevented"] as const) {
    const event = keyboardEvent("1", { [flag]: true });
    assert.equal(isLessonShortcut(event), false, flag);
    assert.equal(choiceShortcut(event, 4), null, flag);
  }
  assert.equal(isLessonShortcut(keyboardEvent("Enter", { keyCode: 229 })), false);
});

test("Choice shortcuts cover only the first four available options", () => {
  assert.deepEqual(["1", "2", "3", "4"].map((key) => choiceShortcut(keyboardEvent(key), 4)), [0, 1, 2, 3]);
  assert.equal(choiceShortcut(keyboardEvent("4"), 3), null);
  assert.equal(choiceShortcut(keyboardEvent("1"), 0), null);
  assert.equal(choiceShortcut(keyboardEvent("5"), 5), null);
  assert.equal(choiceShortcut(keyboardEvent("Enter"), 4), null);
});

test("Diacritics replace a selection, insert at the caret, or append", () => {
  assert.deepEqual(insertAtSelection("Buna!", "ă", 3, 4), { value: "Bună!", caret: 4 });
  assert.deepEqual(insertAtSelection("mulțumec", "s", 7, 7), { value: "mulțumesc", caret: 8 });
  assert.deepEqual(insertAtSelection("Bun", "ă", null, null), { value: "Bună", caret: 4 });
  assert.deepEqual(insertAtSelection("", "î", 0, 0), { value: "î", caret: 1 });
});
