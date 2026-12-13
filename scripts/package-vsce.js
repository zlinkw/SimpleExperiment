"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { stagePackageInputs } = require("./package-inputs");
const root = path.resolve(__dirname, "..");
const pkg = require(path.join(root, "package.json"));
const target = path.join(root, `${pkg.name}-${pkg.version}.vsix`);
if (fs.existsSync(target)) throw new Error(`Package already exists: ${target}`);
const staging = fs.mkdtempSync(path.join(os.tmpdir(), "simple-experiment-package-"));
const temporary = path.join(staging, path.basename(target));
const result = spawnSync(process.execPath, [require.resolve("@vscode/vsce/vsce"), "package", "--no-dependencies",
  "--allow-missing-repository", "--readme-path", "simple_cluster/packaging/minimal-readme.md", "--out", temporary],
  { cwd: stagePackageInputs(root), encoding: "utf8", windowsHide: true, timeout: 60000 });
if (result.status !== 0) throw new Error(`VSIX packaging failed: ${result.error?.message || result.stderr || result.stdout}`);
fs.copyFileSync(temporary, target, fs.constants.COPYFILE_EXCL);
process.stdout.write(`Packaged: ${path.basename(target)}\n`);
