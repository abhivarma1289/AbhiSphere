/** "Expired" (red) · "Expires in 12 days" (amber, < 30 days) · "Valid till 1 May 2030" */
export function expiryChip(iso?: string): { label: string; color: "error" | "warning" | "default" } | null {
  if (!iso) return null;
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  const date = new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  if (days < 0) return { label: `Expired ${date}`, color: "error" };
  if (days <= 30) return { label: days === 0 ? "Expires today" : `Expires in ${days} day${days === 1 ? "" : "s"}`, color: "warning" };
  return { label: `Valid till ${date}`, color: "default" };
}
