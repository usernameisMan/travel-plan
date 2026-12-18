import { createHmac } from "crypto";

// Qiniu Kodo, Singapore region (as0)
const UPLOAD_URL = "https://up-as0.qiniup.com";
const LIST_HOST = "rsf-as0.qiniuapi.com";
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TOKEN_SECONDS = 600;

const REQUIRED_ENV = ["QINIU_ACCESS_KEY", "QINIU_SECRET_KEY", "QINIU_BUCKET", "QINIU_DOMAIN"] as const;

const env = (name: (typeof REQUIRED_ENV)[number]) => (process.env[name] || "").trim();

/** Names of the variables that still need a value; photo uploads are off until this is empty. */
export const missingPhotoStorageConfig = (): string[] => REQUIRED_ENV.filter((name) => !env(name));

// Qiniu expects URL-safe base64 with its padding, which Node's "base64url" drops
const toUrlSafe = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_");

const sign = (text: string) =>
  toUrlSafe(createHmac("sha1", env("QINIU_SECRET_KEY")).update(text).digest("base64"));

const request = async (url: string, init: RequestInit) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    // Qiniu explains the cause in the body, such as a wrong region or an unknown bucket
    throw new Error(`Qiniu responded ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  return response.json();
};

/** Counts the photos under a folder, up to `limit` (1000 at most). */
export async function countPhotos(folder: string, limit: number): Promise<number> {
  const path = `/list?${new URLSearchParams({ bucket: env("QINIU_BUCKET"), prefix: folder, limit: String(limit) })}`;
  const contentType = "application/x-www-form-urlencoded";
  const signature = sign(`POST ${path}\nHost: ${LIST_HOST}\nContent-Type: ${contentType}\n\n`);
  const result = (await request(`https://${LIST_HOST}${path}`, {
    method: "POST",
    headers: { Authorization: `Qiniu ${env("QINIU_ACCESS_KEY")}:${signature}`, "Content-Type": contentType },
  })) as { items?: unknown[] | null };
  return result.items?.length ?? 0;
}

/** Stores a photo and returns its public address. */
export async function storePhoto(key: string, bytes: Buffer, contentType: string): Promise<string> {
  const policy = toUrlSafe(
    Buffer.from(
      JSON.stringify({
        scope: `${env("QINIU_BUCKET")}:${key}`,
        insertOnly: 1,
        deadline: Math.floor(Date.now() / 1000) + UPLOAD_TOKEN_SECONDS,
      })
    ).toString("base64")
  );

  const form = new FormData();
  form.append("key", key);
  form.append("token", `${env("QINIU_ACCESS_KEY")}:${sign(policy)}:${policy}`);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: contentType }), key.split("/").pop());
  await request(UPLOAD_URL, { method: "POST", body: form });

  // The site runs on HTTPS, where browsers block plain HTTP pictures
  const domain = env("QINIU_DOMAIN").replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return `https://${domain}/${key}`;
}
