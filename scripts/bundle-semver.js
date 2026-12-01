const fs = require("node:fs");
const path = require("node:path");
const { collectLocalRuntimeClosure } = require("./runtime-closure");

const root = path.resolve(__dirname, "..");
const dist = process.env.SIMPLE_EXPERIMENT_BUILD_OUTPUT || path.join(root, "dist");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const installed = require("semver/package.json");
if (manifest.dependencies?.semver !== installed.version) throw new Error("SemVer dependency must match the explicitly pinned package version.");
const dependencyRoot = path.dirname(require.resolve("semver/package.json"));
const destination = path.join(dist, "vendor/semver");
const closure = collectLocalRuntimeClosure(dependencyRoot, ["functions/compare.js", "functions/valid.js", "functions/satisfies.js", "ranges/valid.js"]);
let bytes = 0;
for (const { file } of closure) {
  const source = fs.readFileSync(path.join(dependencyRoot, file), "utf8");
  for (const match of source.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)) {
    if (!match[1].startsWith(".")) throw new Error(`SemVer runtime has an unbundled external dependency: ${match[1]}`);
  }
  const target = path.join(destination, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, source, "utf8");
  bytes += Buffer.byteLength(source);
}
fs.writeFileSync(path.join(destination, "LICENSE"), fs.readFileSync(path.join(dependencyRoot, "LICENSE"), "utf8"), "utf8");
fs.writeFileSync(path.join(destination, "package.json"), JSON.stringify({ name: installed.name, version: installed.version, license: installed.license }, null, 2) + "\n", "utf8");
process.stdout.write(`[semver] ${installed.version}, ${closure.length} runtime files, ${bytes} bytes\n`);
// VS Code project settings use JSONC. The VSIX excludes node_modules, so ship
// the pinned parser alongside the other runtime dependencies.
const jsonc = require("jsonc-parser/package.json");
if (manifest.dependencies?.["jsonc-parser"] !== jsonc.version) throw new Error("JSONC parser version does not match package.json.");
const jsoncRoot = path.dirname(require.resolve("jsonc-parser/package.json"));
const jsoncDestination = path.join(dist, "vendor/jsonc-parser");
fs.mkdirSync(jsoncDestination, { recursive: true });
require("esbuild").buildSync({ entryPoints: [path.join(jsoncRoot, jsonc.module)], bundle: true, platform: "node",
  target: "node22", format: "cjs", outfile: path.join(jsoncDestination, "index.js"), legalComments: "none" });
fs.copyFileSync(path.join(jsoncRoot, "LICENSE.md"), path.join(jsoncDestination, "LICENSE"));
require("./verify-jsonc-runtime").verifyJsoncRuntime(path.join(jsoncDestination, "index.js"));
process.stdout.write(`[jsonc-parser] ${jsonc.version} bundled\n`);
// The standalone PLAN checker runs outside the extension bundle.
const yaml = require("yaml/package.json");
if (manifest.dependencies?.yaml !== yaml.version) throw new Error("YAML parser version does not match package.json.");
const yamlRoot = path.dirname(require.resolve("yaml/package.json"));
const yamlDestination = path.join(dist, "vendor/yaml");
fs.mkdirSync(yamlDestination, { recursive: true });
require("esbuild").buildSync({ entryPoints: [require.resolve("yaml")], bundle: true, platform: "node",
  target: "node22", format: "cjs", outfile: path.join(yamlDestination, "index.js"), legalComments: "none" });
fs.copyFileSync(path.join(yamlRoot, "LICENSE"), path.join(yamlDestination, "LICENSE"));
process.stdout.write(`[yaml] ${yaml.version} bundled\n`);
