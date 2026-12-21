export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** Phones and tablets get the system share sheet; with a mouse, copying the link is quicker. */
export function canUseShareSheet(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
}

const PROMO_DESCRIPTION_MAX = 120;

/**
 * Promo text a creator pastes into chats and posts: title, the route's own intro, then the link.
 * The intro is the public description (also shown on route cards), never stops or place types.
 */
export function buildShareMessage({
  title,
  description,
  url,
  codeGated = false,
  isZh,
}: {
  title?: string;
  description?: string;
  url: string;
  codeGated?: boolean;
  isZh: boolean;
}): string {
  const lines: string[] = [];
  const name = title?.trim();
  if (name) lines.push(isZh ? `【${name}】` : `“${name}”`);
  const intro = description?.replace(/\s+/g, " ").trim();
  if (intro) {
    const chars = Array.from(intro);
    lines.push(chars.length > PROMO_DESCRIPTION_MAX ? `${chars.slice(0, PROMO_DESCRIPTION_MAX).join("")}…` : intro);
  }
  const cta = codeGated
    ? isZh
      ? "打开后凭码解锁，在 PlanPinGo 地图上按天跟着走："
      : "Unlock it with a pass, then follow it day by day on the PlanPinGo map:"
    : isZh
    ? "在 PlanPinGo 地图上按天跟着走："
    : "Follow it day by day on the PlanPinGo map:";
  lines.push(`${cta}${isZh ? "" : " "}${url}`);
  return lines.join("\n");
}

/** Open the share sheet where there is one, otherwise copy the link (with `text` in front when given). */
export async function shareLink({
  title,
  url,
  text,
}: {
  title?: string;
  url: string;
  /** Promo text that already ends with the url (see buildShareMessage); sent and copied instead of the bare link */
  text?: string;
}): Promise<ShareResult> {
  if (canUseShareSheet()) {
    try {
      // The text carries the url itself: passing url too makes many apps paste the link twice
      await navigator.share(text ? { title, text } : { title, url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Some in-app browsers expose the API but refuse the call
    }
  }
  return (await copyText(text || url)) ? "copied" : "failed";
}
