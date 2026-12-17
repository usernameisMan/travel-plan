import { prepareChatImage } from "@/components/AiPlanner/chatImages";
import { http } from "@/lib/http";

let enabled: Promise<boolean> | null = null;

/** Whether the server has photo storage. Asked once per visit; a failed check is asked again. */
export function isPhotoUploadEnabled(): Promise<boolean> {
  enabled ??= http
    .get<{ data?: { enabled?: boolean } }>("/api/uploads/config")
    .then((res) => Boolean(res?.data?.enabled))
    .catch(() => {
      enabled = null;
      return false;
    });
  return enabled;
}

/** Shrinks the photo, which also drops the GPS position stored inside it, and returns its public address. */
export async function uploadPhoto(file: File): Promise<string> {
  const { full } = await prepareChatImage(file);
  const res = await http.post<{ data?: { url?: string } }>("/api/uploads/photos", { image: full });
  if (!res?.data?.url) throw new Error("Upload returned no address");
  return res.data.url;
}
