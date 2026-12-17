// Creator contact info is free text shown to every signed-in user, never to anonymous visitors.

const CONTACT_MAX_LENGTH = 160;

// Defense in depth: clients render contact as plain text, but strip markup and control characters anyway
export function sanitizeContact(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, CONTACT_MAX_LENGTH);
}

// Anonymous requests get an empty contact; signed-in users see it
export function visibleContact(contact: unknown, currentUserId?: string | null): string {
  if (!currentUserId) return "";
  return typeof contact === "string" ? contact : "";
}
