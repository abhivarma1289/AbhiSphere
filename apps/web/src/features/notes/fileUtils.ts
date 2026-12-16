/** Helpers for the ORIGINAL uploaded files (view / download). */

export type FileKind = "image" | "pdf" | "text" | "audio" | "other";

export function kindOf(fileName: string): FileKind {
  if (/\.(png|jpe?g|webp)$/i.test(fileName)) return "image";
  if (/\.pdf$/i.test(fileName)) return "pdf";
  if (/\.(txt|md)$/i.test(fileName)) return "text";
  if (/\.(webm|m4a|ogg|mp3|wav)$/i.test(fileName)) return "audio";
  return "other"; // DOCX, HEIC… → download only
}

/** Shown in the in-app viewer (audio gets its own player; DOCX/HEIC → download only). */
export function canView(fileName: string): boolean {
  const kind = kindOf(fileName);
  return kind !== "other" && kind !== "audio";
}

/** Save a Blob as a file with its original name. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
