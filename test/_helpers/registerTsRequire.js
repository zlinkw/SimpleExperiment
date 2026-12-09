const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

if (!Module._extensions[".ts"]) {
  Module._extensions[".ts"] = (loaded, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const code = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      fileName: filename,
    }).outputText;
    // Source tests use the same bundled YAML runtime as the installed extension.
    const originalRequire = loaded.require;
    loaded.require = function (specifier) {
      if (specifier === "../vendor/yaml" || specifier === "../../vendor/yaml") {
        return originalRequire.call(this, path.join(process.env.SIMPLE_EXPERIMENT_BUILD_OUTPUT || path.join(__dirname, "../../dist"), "vendor/yaml"));
      }
      return originalRequire.call(this, specifier);
    };
    loaded._compile(code, filename);
  };
}
