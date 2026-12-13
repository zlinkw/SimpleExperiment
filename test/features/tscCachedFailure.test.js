"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const script = require.resolve("../../scripts/tsc-cached.js");
const source = require("node:fs").readFileSync(script, "utf8");

// Keep both the compiler and filesystem in memory. A TS7 write error can persist in the
// incremental data after the underlying file is no longer mapped by another process.
function fixture() {
  const root = path.resolve("tsc-fixture"), bin = path.join(root, "typescript", "bin", "tsc");
  const input = path.join(root, "src", "a.ts"), output = path.join(root, "dist", "a.js");
  const files = new Map([[bin, ""], [path.join(root, "typescript", "package.json"), '{"name":"typescript","version":"7.0.2"}'],
    [path.join(root, "tsconfig.json"), "{}"], [input, "export const a = 1;"]]);
  const fs = {
    realpathSync: name => name,
    existsSync: name => files.has(name),
    readFileSync(name) {
      if (!files.has(name)) throw Object.assign(Error(name), { code: "ENOENT" });
      return files.get(name);
    },
    mkdirSync() {},
    writeFileSync: (name, data) => files.set(name, data),
    copyFileSync: (from, to) => files.set(to, fs.readFileSync(from)),
    renameSync(from, to) {
      const entries = [...files].filter(([name]) => name === from || name.startsWith(from + path.sep));
      assert.ok(entries.length);
      for (const [name, data] of entries) {
        files.set(to + name.slice(from.length), data);
        files.delete(name);
      }
    },
  };
  const builds = [];
  function spawnSync(_exe, args) {
    assert.equal(args[0], bin);
    assert.ok(args.includes("--incremental"));
    const info = args[args.indexOf("--tsBuildInfoFile") + 1];
    builds.push({ info, previous: files.get(info) });
    if (builds.length === 1 || files.get(info) === "TS5033") {
      files.set(info, "TS5033");
      return { status: 2, stdout: "error TS5033: Cannot write file" };
    }
    if (files.has(info)) return { status: 0, stdout: "" };
    files.set(info, "clean");
    files.set(output, "exports.a = 1;");
    return { status: 0, stdout: "TSFILE: " + output + "\nTSFILE: " + info + "\n" };
  }
  const ts = {
    version: "5.9.3",
    readConfigFile: (name, read) => ({ config: JSON.parse(read(name)) }),
    parseJsonConfigFileContent: () => ({ fileNames: [input], options: {} }),
  };
  function run(...args) {
    const exit = {};
    const processStub = {
      argv: ["node", script, ...args], cwd: () => root, platform: process.platform, arch: process.arch, version: process.version,
      env: { PSG_TSC7_BIN: bin }, hrtime: process.hrtime, stdout: { write() {} }, stderr: { write() {} },
      exit(code) { processStub.exitCode = code; throw exit; },
    };
    try {
      vm.runInNewContext(source, {
        __dirname: path.dirname(script), process: processStub,
        require(name) {
          if (name === "node:fs") return fs;
          if (name === "node:child_process") return { spawnSync };
          if (name === path.resolve(path.dirname(script), "..", "node_modules", "typescript")) return ts;
          assert.ok(["node:path", "node:crypto", "node:os"].includes(name));
          return require(name);
        },
      });
    } catch (error) { if (error !== exit) throw error; }
    return processStub.exitCode;
  }
  return { run, files, fs, builds };
}

test("failed TS7 emit is sealed with its diagnostics before recompiling the same input", () => {
  const { run, files, builds } = fixture();
  assert.equal(run(), 2);
  const info = builds[0].info, state = path.join(path.dirname(info), "state.json");
  const failed = files.get(state);
  assert.equal(JSON.parse(failed).status, "failed");
  assert.equal(run("--verify-only"), 1);
  assert.equal(files.get(info), "TS5033");
  assert.equal(builds.length, 1);
  assert.equal(run(), 0);
  assert.deepEqual(builds[1], { info, previous: undefined });
  const archived = [...files.keys()].find(name => name.startsWith(path.dirname(info) + ".stale-") && path.basename(name) === "state.json");
  assert.equal(files.get(archived), failed);
  assert.equal(files.get(path.join(path.dirname(archived), path.basename(info))), "TS5033");
  const recovered = JSON.parse(files.get(state));
  assert.equal(recovered.status, "complete");
  assert.equal(recovered.inputHash, JSON.parse(failed).inputHash);
  assert.equal(recovered.mode, "cold");
  assert.equal(recovered.missReason, "previous-failed");
  assert.deepEqual(Object.keys(recovered.outputs), ["dist/a.js"]);
  assert.equal(run("--verify-only"), 0);
  assert.equal(run(), 0);
  assert.deepEqual(builds[2], { info, previous: "clean" });
  assert.equal(JSON.parse(files.get(state)).mode, "incremental");
});

test("failed cache rotation stops before invoking the compiler or replacing failure evidence", () => {
  const { run, files, fs, builds } = fixture();
  assert.equal(run(), 2);
  const before = new Map(files);
  fs.renameSync = () => { throw Error("EBUSY"); };
  assert.throws(() => run(), /EBUSY/);
  assert.equal(builds.length, 1);
  assert.deepEqual(files, before);
});
