"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { GENERATED_README_REL_PATH } = require("./package-minimal-readme");

// VSCE enumerates the whole tree before applying .vscodeignore. Keep local
// reports and worktrees out of both the packager and the matching vsce ls.
function stagePackageInputs(root) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "simple-experiment-inputs-"));
  const inputs = ["package.json", ".vscodeignore", "LICENSE.txt", "bin", "dist", "vendor",
    "scripts/check-static.js", "scripts/command-plan-static.js", GENERATED_README_REL_PATH];
  for (const entry of inputs) {
    fs.cpSync(path.join(root, entry), path.join(folder, entry), {
      recursive: true,
      filter(source) {
        if (fs.lstatSync(source).isSymbolicLink()) throw new Error("Unexpected package link: " + source);
        return true;
      },
    });
  }
  return folder;
}
module.exports = { stagePackageInputs };
