"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.staticEntrypointProbe = staticEntrypointProbe;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const pending = new Map();
/** Static Windows entry probe. No imports, interpreter launch or environment management. */
async function staticEntrypointProbe(root, template) {
    const command = String(template || "").trim();
    if (!command)
        return { ok: false, error: "指令为空" };
    // Compound shell commands can intentionally handle a missing entry themselves.
    // Their control flow is not a direct script invocation that this probe can decide.
    if (/[\r\n|;&<>]/.test(command))
        return { ok: true, checked: false };
    const match = command.match(/^python(?:\d+(?:\.\d+)?)?\s+(?:(?:-u|-B|-E|-I|-s|-S)\s+)*(?:"([^"]+)"|'([^']+)'|([^\s]+))/);
    const script = match?.[1] || match?.[2] || match?.[3] || "";
    // Shell expansion or escaping changes the actual pathname; the local probe
    // cannot safely infer it from the command token.
    if (!script || script.startsWith("-") || script.startsWith("~") || /[${}*?\[\]`\\]/.test(script) || path.isAbsolute(script))
        return { ok: true, checked: false };
    const canonical = await fs.realpath(root), file = path.resolve(canonical, script);
    const relative = path.relative(canonical, file);
    if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative))
        return { ok: true, checked: false };
    const key = JSON.stringify([canonical, file, command]);
    if (pending.has(key))
        return { ...await pending.get(key) };
    const work = (async () => {
        let before;
        try {
            before = await fs.stat(file, { bigint: true });
        }
        catch (error) {
            if (error.code !== "ENOENT")
                throw error;
            return { ok: false, checked: true, error: `入口文件不存在: ${script}`, tail: `${script} not found` };
        }
        if (!before.isFile())
            return { ok: false, checked: true, error: `入口不是文件: ${script}` };
        return { ok: true, checked: true };
    })();
    pending.set(key, work);
    try {
        return { ...await work };
    }
    finally {
        if (pending.get(key) === work)
            pending.delete(key);
    }
}
