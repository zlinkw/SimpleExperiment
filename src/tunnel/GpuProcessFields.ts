export const GPU_PROCESS_FIELDS = ["pid", "name", "memoryMb", "user", "command"] as const;
export type GpuProcessField = typeof GPU_PROCESS_FIELDS[number];

// The setting has application scope. HTTP pulls and each newly opened SSE
// stream in this extension host must use the same selection.
let selected: readonly GpuProcessField[] = GPU_PROCESS_FIELDS.slice(0, 3);

export function normalizeGpuProcessFields(value: unknown): GpuProcessField[] {
  return GPU_PROCESS_FIELDS.filter(field => Array.isArray(value) && value.includes(field));
}

export function configureGpuProcessFields(value: unknown): boolean {
  const next = normalizeGpuProcessFields(value);
  if (selected.join(",") === next.join(",")) return false;
  selected = next;
  return true;
}

export function gpuProcessFields(): readonly GpuProcessField[] {
  return selected;
}

export function gpuProcessHeader(): string {
  return selected.join(",") || "none";
}
