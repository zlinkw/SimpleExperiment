"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.workerProjectPathIssue = workerProjectPathIssue;
/** A code directory is a proper Linux child of its declared parent, not the parent itself. */
function workerProjectPathIssue(worker) {
    const clean = (value) => String(value ?? "").trim().replace(/\/+/g, "/").replace(/\/+$/, "");
    const raw = String(worker?.projectWorkDir ?? "").trim();
    if (!raw)
        return undefined; // Inherit the project folder name during setup.
    const rawParent = String(worker?.agentProjectDir ?? "").trim();
    const code = clean(raw);
    const parent = clean(rawParent);
    const safe = (absolute) => absolute.startsWith("/") && Array.from(absolute).every(character => {
        const value = character.charCodeAt(0);
        return value >= 32 && value !== 42 && value !== 63 && value !== 92;
    })
        && !absolute.split("/").some(part => part === "." || part === "..");
    if (code === parent && code)
        return "项目代码目录必须位于项目父目录之下，请在服务器设置中修正。";
    if (!safe(raw) || !safe(rawParent) || !parent || !code.startsWith(parent + "/"))
        return "项目代码目录必须是项目父目录内的绝对路径，请在服务器设置中修正。";
    return undefined;
}
