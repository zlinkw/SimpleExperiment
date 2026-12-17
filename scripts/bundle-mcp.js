"use strict";
const fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, "..");
const dist = process.env.SIMPLE_EXPERIMENT_BUILD_OUTPUT || path.join(root, "dist");
const result = require("esbuild").buildSync({
  entryPoints: { server: path.join(root, "src/mcp/Server.ts"), "confirmation-host": path.join(root, "src/mcp/ChatConfirmationEndpoint.ts") },
  outdir: path.join(dist, "mcp"), outExtension: { ".js": ".cjs" },
  bundle: true, platform: "node", target: "node22", format: "cjs", metafile: true,
  legalComments: "inline", minify: false,
});
const packages = new Set();
const modulesRoot = fs.realpathSync(path.join(root, "node_modules"));
for (const input of Object.keys(result.metafile.inputs)) {
  if (!input.includes("node_modules/")) continue;
  let directory = fs.realpathSync(path.dirname(path.resolve(root, input)));
  let found = false;
  while (directory.startsWith(modulesRoot + path.sep) && path.basename(directory) !== "node_modules") {
    const metadata = path.join(directory, "package.json");
    if (fs.existsSync(metadata)) {
      const pkg = JSON.parse(fs.readFileSync(metadata, "utf8"));
      if (typeof pkg.name === "string" && pkg.name && typeof pkg.version === "string" && pkg.version) {
        packages.add(directory); found = true; break;
      }
    }
    directory = path.dirname(directory);
  }
  if (!found) throw new Error("MCP dependency package identity not found: " + input);
}
if (!packages.size) throw new Error("MCP bundle contains no attributable dependency notices");
const notices = [...packages].sort().map(directory => {
  const pkg = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
  const licenses = fs.readdirSync(directory).filter(name => /^(license|licence|copying|notice)(\.|$)/i.test(name));
  if (!pkg.license || !licenses.length) throw new Error("MCP dependency license not found: " + pkg.name);
  const texts = licenses.map(name => fs.readFileSync(path.join(directory, name), "utf8"));
  if (texts.some(text => !text.trim())) throw new Error("MCP dependency license is empty: " + pkg.name);
  return [pkg.name + " " + pkg.version + " (" + pkg.license + ")", ...texts].join("\n");
});
fs.writeFileSync(path.join(dist, "mcp/THIRD-PARTY-NOTICES.txt"), notices.join("\n\n").split(/\r?\n/).map(line => line.trimEnd()).join("\n"), "utf8");
process.stdout.write(`MCP bundled with ${packages.size} dependency notices.\n`);
