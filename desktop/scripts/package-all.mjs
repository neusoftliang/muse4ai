// One macOS run: rebuild once, then the Windows ZIP plus Apple silicon and Intel DMGs.
// Usage: npm run package:all
// The Windows Setup EXE still needs Inno Setup on Windows (`npm run package:setup`).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.platform !== "darwin") throw new Error("Run on macOS: npm run package:all");

const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run("npm", ["run", "build"]);
run(process.execPath, ["scripts/package-win.mjs"]);
for (const arch of ["arm64", "x64"]) run(process.execPath, ["scripts/package-mac.mjs", arch]);

const { productName, version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
for (const file of [
  path.join(root, "release", `${productName}-${version}-win-x64.zip`),
  path.join(root, "release-mac", "arm64", `${productName}-${version}-mac-arm64.dmg`),
  path.join(root, "release-mac", "x64", `${productName}-${version}-mac-x64.dmg`),
]) console.log(file);
