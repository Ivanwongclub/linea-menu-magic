export type ModelFormat = "obj" | "stl" | "glb";

const NAME_RE = /\.(obj|stl|glb)(?:\.zip)?(?:$|[?#])/i;

/** Filename, storage path, or URL — blob URLs need the original name passed separately. */
export function modelFormatFromName(name: string | null | undefined): ModelFormat | null {
  if (!name) return null;
  const match = name.match(NAME_RE);
  return match ? (match[1].toLowerCase() as ModelFormat) : null;
}

export function isModelFilename(name: string): boolean {
  return modelFormatFromName(name) != null;
}

/** Export in the format of the exact model currently rendered in the editor. */
export function exportFormatForSource(
  localModelName: string | null | undefined,
  activeProductFormat: ModelFormat | null,
  primaryStoragePath: string | null | undefined,
): ModelFormat | null {
  return modelFormatFromName(localModelName)
    ?? activeProductFormat
    ?? modelFormatFromName(primaryStoragePath);
}
