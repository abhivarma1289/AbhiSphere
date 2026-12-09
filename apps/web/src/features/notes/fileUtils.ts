/** Helpers for the ORIGINAL uploaded files (view / download). */

export type FileKind = "image" | "pdf" | "text" | "other";

export function kindOf(fileName: string): FileKind {
  if (/\.(png|jpe?g|webp)$/i.test(fileName)) return "image";
  if (/\.pdf$/i.test(fileName)) return "pdf";
  if (/\.(txt|md)$/i.test(fileName)) return "text";
  return "other"; // DOCX, HEIC… → download only
}

/** Browsers can't show these inside the page → only offer Download. */
export function canView(fileName: string): boolean {
  return kindOf(fileName) !== "other";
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
