"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GPU_PROCESS_FIELDS = void 0;
exports.normalizeGpuProcessFields = normalizeGpuProcessFields;
exports.configureGpuProcessFields = configureGpuProcessFields;
exports.gpuProcessFields = gpuProcessFields;
exports.gpuProcessHeader = gpuProcessHeader;
exports.GPU_PROCESS_FIELDS = ["pid", "name", "memoryMb", "user", "command"];
// The setting has application scope. HTTP pulls and each newly opened SSE
// stream in this extension host must use the same selection.
let selected = exports.GPU_PROCESS_FIELDS.slice(0, 3);
function normalizeGpuProcessFields(value) {
    return exports.GPU_PROCESS_FIELDS.filter(field => Array.isArray(value) && value.includes(field));
}
function configureGpuProcessFields(value) {
    const next = normalizeGpuProcessFields(value);
    if (selected.join(",") === next.join(","))
        return false;
    selected = next;
    return true;
}
function gpuProcessFields() {
    return selected;
}
function gpuProcessHeader() {
    return selected.join(",") || "none";
}
