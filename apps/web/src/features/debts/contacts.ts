import type { DebtPerson } from "./types";

/**
 * 📇 Pick people from the PHONE's contacts (Contact Picker API — Android Chrome).
 * The phone shows its own picker; we only get the names/numbers you choose. Nothing is synced or stored
 * except the person you save. Other browsers (iPhone, desktop) → just type the name.
 */
type ContactsManager = {
  select: (props: ("name" | "tel")[], opts?: { multiple?: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};
const manager = (): ContactsManager | undefined => (navigator as Navigator & { contacts?: ContactsManager }).contacts;

export const contactsSupported = () => typeof navigator !== "undefined" && !!manager() && "ContactsManager" in window;

export async function pickContacts(multiple = false): Promise<DebtPerson[]> {
  const m = manager();
  if (!m) return [];
  try {
    const picked = await m.select(["name", "tel"], { multiple });
    return picked
      .map((c) => ({ name: (c.name?.[0] ?? c.tel?.[0] ?? "").trim().slice(0, 60), phone: c.tel?.[0]?.trim().slice(0, 30) }))
      .filter((p) => p.name);
  } catch {
    return []; // closed the picker
  }
}

/** 💬 "Hi Ravi, a gentle reminder…" in WhatsApp (you press send — nothing is sent automatically) */
export function whatsappReminder(person: DebtPerson, text: string): string | undefined {
  const digits = (person.phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return undefined;
  const number = digits.length === 10 ? `91${digits}` : digits; // a 10-digit Indian number → +91
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
