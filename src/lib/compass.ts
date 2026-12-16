/** Call directly inside a user tap/click handler on iOS 13+ to unlock webkitCompassHeading */
export async function requestCompassPermission(): Promise<"granted" | "denied" | "unsupported"> {
  if (typeof window === "undefined") return "unsupported";
  const DOE = window.DeviceOrientationEvent as any;
  if (!DOE) return "unsupported";
  if (typeof DOE.requestPermission === "function") {
    try {
      const res = await DOE.requestPermission();
      return res === "granted" ? "granted" : "denied";
    } catch {
      return "denied";
    }
  }
  return "granted";
}
