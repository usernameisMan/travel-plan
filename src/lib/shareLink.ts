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

/** Open the share sheet where there is one, otherwise copy the link. */
export async function shareLink({ title, url }: { title?: string; url: string }): Promise<ShareResult> {
  if (canUseShareSheet()) {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Some in-app browsers expose the API but refuse the call
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
