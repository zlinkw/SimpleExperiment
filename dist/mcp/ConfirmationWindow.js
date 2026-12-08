"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withChatConfirmation = withChatConfirmation;
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const ChatConfirmations_1 = require("./ChatConfirmations");
/** Local facade: native commands retain their dialogs; only the current MCP call uses chat prompts. */
function withChatConfirmation(native) {
    const window = new Proxy(native.window, { get(target, key) {
            const original = Reflect.get(target, key);
            if (!["showInformationMessage", "showWarningMessage", "showErrorMessage", "showQuickPick", "showInputBox", "showOpenDialog", "showSaveDialog"].includes(String(key)))
                return original;
            return async (...args) => {
                if (!(0, ChatConfirmations_1.chatConfirmationActive)())
                    return original.apply(target, args);
                if (["showInformationMessage", "showWarningMessage", "showErrorMessage"].includes(String(key))) {
                    const options = typeof args[1] === "object" && !Object.hasOwn(args[1], "title") ? args[1] : {};
                    const items = args.slice(options === args[1] ? 2 : 1);
                    if (!items.length)
                        return original.apply(target, args);
                    const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "choice", title: args[0], detail: options.detail,
                        choices: items.map((item, i) => ({ id: String(i), label: typeof item === "string" ? item : item.title, isCloseAffordance: item.isCloseAffordance })) });
                    if (reply?.decision !== "confirm")
                        return undefined;
                    if (reply.selection?.length !== 1 || !items[Number(reply.selection[0])] || String(Number(reply.selection[0])) !== reply.selection[0])
                        throw Error("MCP_CONFIRMATION_CHOICE_INVALID");
                    return items[Number(reply.selection[0])];
                }
                if (key === "showQuickPick") {
                    const items = await args[0], options = args[1] || {};
                    const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "choice", title: options.title || options.placeHolder || "选择操作", detail: options.placeHolder,
                        multiple: !!options.canPickMany, choices: items.map((item, i) => ({ id: String(i), label: typeof item === "string" ? item : item.label,
                            description: item.description, detail: item.detail, kind: item.kind, picked: item.picked })) });
                    if (reply?.decision !== "confirm")
                        return undefined;
                    const ids = reply.selection || [];
                    if ((!options.canPickMany && ids.length !== 1) || new Set(ids).size !== ids.length || ids.some(id => String(Number(id)) !== id || !items[Number(id)] || items[Number(id)].kind === -1))
                        throw Error("MCP_CONFIRMATION_CHOICE_INVALID");
                    return options.canPickMany ? ids.map(id => items[Number(id)]) : items[Number(ids[0])];
                }
                const options = args[0] || {};
                if (key === "showInputBox") {
                    // Password input stays on the native channel, never exposed to the chat log.
                    if (options.password)
                        return original.apply(target, args);
                    const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "input", title: options.title || options.prompt || "输入", detail: options.prompt,
                        value: options.value, placeHolder: options.placeHolder });
                    if (reply?.decision !== "confirm")
                        return undefined;
                    if (typeof reply.value !== "string")
                        throw Error("MCP_CONFIRMATION_INPUT_REQUIRED");
                    const validation = await options.validateInput?.(reply.value);
                    if (validation && (typeof validation === "string" || validation.severity === 3))
                        throw Error(typeof validation === "string" ? validation : validation.message);
                    return reply.value;
                }
                const reply = await (0, ChatConfirmations_1.requestChatConfirmation)({ kind: "paths", title: options.title || (key === "showSaveDialog" ? "选择保存路径" : "选择路径"),
                    defaultPath: options.defaultUri?.fsPath, canSelectMany: !!options.canSelectMany,
                    canSelectFiles: options.canSelectFiles !== false, canSelectFolders: !!options.canSelectFolders, filters: options.filters });
                if (reply?.decision !== "confirm")
                    return undefined;
                if (!reply.paths?.length || ((!options.canSelectMany || key === "showSaveDialog") && reply.paths.length !== 1))
                    throw Error("MCP_CONFIRMATION_PATH_REQUIRED");
                if (reply.paths.some(file => !(0, node_path_1.isAbsolute)(file)))
                    throw Error("MCP_CONFIRMATION_ABSOLUTE_PATH_REQUIRED");
                const uris = reply.paths.map(file => native.Uri.file(file));
                if (key === "showOpenDialog")
                    for (const uri of uris) {
                        const entry = await (0, promises_1.stat)(uri.fsPath);
                        if (entry.isDirectory() ? !options.canSelectFolders : !entry.isFile() || options.canSelectFiles === false)
                            throw Error("MCP_CONFIRMATION_PATH_TYPE_INVALID");
                    }
                return key === "showSaveDialog" ? uris[0] : uris;
            };
        } });
    return { ...native, window };
}
