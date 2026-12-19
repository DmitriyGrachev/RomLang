import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mount } from "./fixtures/lesson-hook-harness.mjs";

const phrase = {
  ro: "Știu că știi.", ru: "Я знаю, что ты знаешь.", roAuthor: "example",
  roId: 10, roUrl: "https://tatoeba.org/en/sentences/show/10",
  license: "CC BY 2.0 FR", licenseUrl: "https://creativecommons.org/licenses/by/2.0/fr/",
  translationSource: "RomLang",
};
const data = {
  "G.A1.01": [
    null, { ...phrase, roAuthor: " " }, { ...phrase, licenseUrl: "javascript:void(0)" },
    { ...phrase, roUrl: "https://tatoeba.org.example/en/sentences/show/10" },
    { ...phrase, licenseUrl: phrase.licenseUrl + "?redirect=elsewhere" },
    { ...phrase, roId: 11 }, { ...phrase, translationSource: "unknown" },
    { ...phrase, license: "unknown" },
  ],
  "G.A1.03": [phrase, { ...phrase, roId: 11, roUrl: phrase.roUrl.slice(0, -1) + "1",
    ro: "Ți-e dor de mine?", ru: "Ты скучаешь по мне?" }],
};

register("./fixtures/jsx-loader.mjs", import.meta.url, { data: { lessonInteractions: true } });
const loader = `
  export function resolve(name, context, next) {
    if (context.parentURL?.endsWith("/screens/ExtraPractice.tsx")) {
      if (name === "react") return next("${new URL("./fixtures/lesson-hook-harness.mjs", import.meta.url).href}", context);
      if (name === "../../lib/course/content-client.ts") {
        return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent('export async function loadExtraPractice() { return ${JSON.stringify(data)} }') };
      }
    }
    return next(name, context);
  }
`;
register("data:text/javascript," + encodeURIComponent(loader), import.meta.url);
const { ExtraPractice } = await import("../app/screens/ExtraPractice.tsx");
const { WordBank } = await import("../app/ds/WordBank.tsx");
const { SayButton } = await import("../app/ds/SayButton.tsx");

type Props = {
  children?: ReactNode;
  onClick?: () => void;
  onChange?: (indices: number[]) => void;
  tokens?: string[];
  selectedIndices?: number[];
  text?: string;
};

function find(tree: ReactNode, target: unknown): Props {
  for (const child of Children.toArray(tree)) {
    if (!isValidElement<Props>(child)) continue;
    if (child.type === target || child.props.children === target) return child.props;
    const match = find(child.props.children, target);
    if (match.children || match.tokens || match.text) return match;
  }
  return {};
}

async function open(id?: string) {
  const page = mount();
  const calls: string[][] = [];
  const render = () => page.render(ExtraPractice, {
    id, learning: {}, navigate: (...args: string[]) => calls.push(args),
  });
  assert.match(renderToStaticMarkup(render()), /Загружаем/);
  page.commit();
  for (let i = 0; i < 100 && find(render(), "p").children === "Загружаем фразы…"; i++) await pause(5);
  const tree = render();
  page.unmount();
  return { tree, calls };
}

test("No usable sources or no phrases for this chapter returns to the requested lesson", async () => {
  for (const id of ["G.A1.01", "G.A2.35"]) {
    const { tree, calls } = await open(id);
    assert.match(renderToStaticMarkup(tree), /пока нет/);
    find(tree, "К уроку").onClick!();
    assert.deepEqual(calls, [["learn", id]]);
  }
});

test("Extra practice defaults to the first usable chapter and keeps attempts local", async () => {
  const { tree, calls } = await open();
  const practice = tree.props.children;
  const screen = mount();
  const render = () => screen.render(practice.type, practice.props);
  const markup = renderToStaticMarkup(render());
  assert.match(markup, /1 из 2/);
  assert.match(markup, /Я знаю, что ты знаешь/);
  assert.doesNotMatch(markup, /Ты скучаешь|javascript:|<audio/);
  assert.equal(markup.match(/rel="noopener noreferrer"/g)?.length, 4);
  for (const value of [phrase.roAuthor, phrase.roUrl, phrase.licenseUrl, phrase.license, "команда RomLang"]) {
    assert.ok(markup.includes(value));
  }
  assert.equal(find(render(), SayButton).text, phrase.ro);
  const bank = find(render(), WordBank);
  assert.deepEqual(bank.tokens?.slice().sort(), phrase.ro.split(" ").sort());
  bank.onChange!([2, 0, 1]);
  find(render(), "Показать пример").onClick!();
  assert.match(renderToStaticMarkup(render()), /Știu că știi\./);
  assert.deepEqual(find(render(), WordBank).selectedIndices, [2, 0, 1]);
  const retry = Children.toArray(render().props.children).find(child =>
    isValidElement<{className?: string}>(child) && child.props.className === "rl-extra-help");
  find(retry, "button").onClick!();
  assert.deepEqual(find(render(), WordBank).selectedIndices, []);
  find(render(), "Показать пример").onClick!();
  find(render(), "Дальше").onClick!();
  assert.equal(find(render(), SayButton).text, "Ți-e dor de mine?");
  assert.match(renderToStaticMarkup(render()), /2 из 2/);
  find(render(), "Показать пример").onClick!();
  assert.deepEqual(calls, []);
  find(render(), "К уроку").onClick!();
  assert.deepEqual(calls, [["learn", "G.A1.03"]]);
  screen.unmount();
});
