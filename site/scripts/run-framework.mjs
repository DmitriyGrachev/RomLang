import { spawnSync } from "node:child_process";
import { readdirSync, realpathSync, rmSync, watch } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
const managedLinux = readExecutionProfile() === "managed-linux";

const generated = spawnSync(process.execPath, [
  "--experimental-strip-types",
  fileURLToPath(new URL("./build-content-bundles.mjs", import.meta.url)),
  "--grading-only",
], { stdio: "inherit" });
if (generated.error) throw generated.error;
if (generated.status !== 0) process.exit(generated.status ?? 1);

const { buildContentBundles } = await import("./build-content-bundles.mjs");
const publicContent = new URL("../public/content/", import.meta.url);
const { bundlePaths } = buildContentBundles(fileURLToPath(publicContent));
for (const name of ["today.json", "route.json", "grading-catalog.json"]) {
  rmSync(new URL(name, publicContent), { force: true });
}
const activeDigests = new Set(Object.values(bundlePaths).map(path => path.split('/')[0]));
const contentRoot = realpathSync(publicContent);
for (const entry of readdirSync(publicContent, { withFileTypes: true })) {
  if (entry.isDirectory() && /^[a-f0-9]{64}$/.test(entry.name) && !activeDigests.has(entry.name)) {
    const path = resolve(contentRoot, entry.name);
    if (realpathSync(path) === path) rmSync(path, { recursive: true });
  }
}

if (command === "dev") {
  let rebuildTimer;
  const generator = fileURLToPath(new URL("./build-content-bundles.mjs", import.meta.url));
  const watcher = watch(new URL("../content/", import.meta.url), { recursive: true, persistent: false }, () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      // A fresh process reloads the generator's imported JSON after an edit.
      const result = spawnSync(process.execPath, [
        "--experimental-strip-types", generator, "--out", fileURLToPath(publicContent),
      ], { stdio: "inherit" });
      if (result.status !== 0) console.error("Could not regenerate content bundles", result.error ?? result.status);
      // Keep the server grading catalog in step with the content the browser sees.
      const grading = spawnSync(process.execPath, ["--experimental-strip-types", generator, "--grading-only"], { stdio: "inherit" });
      if (grading.status !== 0) console.error("Could not regenerate the server grading catalog", grading.error ?? grading.status);
    }, 200);
  });
  watcher.on("error", error => console.error("Content watcher failed", error));
}

if (managedLinux && command === "build") {
  const result = spawnSync("bash", [
    fileURLToPath(new URL("./build-verified.sh", import.meta.url)), ...args,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

// Import in this process so the preview owner retains its PID and signals.
const cli = new URL(managedLinux
  ? "../node_modules/vite/bin/vite.js"
  : "../node_modules/vinext/dist/cli.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), command,
  ...(!managedLinux && command === "dev" ? ["--port", "5173"] : []), ...args];
await import(cli.href);
