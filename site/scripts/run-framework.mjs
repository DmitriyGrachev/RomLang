import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
const managedLinux = readExecutionProfile() === "managed-linux";

const { buildContentBundles } = await import("./build-content-bundles.mjs");
const publicContent = new URL("../public/content/", import.meta.url);
const { contentHash } = buildContentBundles(fileURLToPath(publicContent));
for (const entry of readdirSync(publicContent, { withFileTypes: true })) {
  if (entry.isDirectory() && /^[a-f0-9]{64}$/.test(entry.name) && entry.name !== contentHash) {
    rmSync(new URL(entry.name, publicContent), { recursive: true });
  }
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
