import { readFile } from "node:fs/promises";
import ts from "typescript";

const components = new URL("../../app/ds/", import.meta.url).href;

export async function load(url, context, nextLoad) {
  if (!url.startsWith(components) || !url.endsWith(".tsx")) {
    return nextLoad(url, context);
  }

  const source = await readFile(new URL(url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
