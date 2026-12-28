import * as crypto from "crypto";

// Alibaba Cloud "SMS verification" (号码认证服务 → 短信认证). Alibaba makes the code, sends it and checks it;
// we never see or store it. Docs: https://help.aliyun.com/zh/pnvs/use-cases/sms-verify-for-individual-developers

const ENDPOINT = "dypnsapi.aliyuncs.com";
const API_VERSION = "2017-05-25";
const ALGORITHM = "ACS3-HMAC-SHA256";
export const CODE_LENGTH = 6;
const CODE_VALID_MINUTES = 5;
export const RESEND_SECONDS = 60;

interface SmsConfig {
  accessKeyId: string;
  accessKeySecret: string;
  signName: string;
  templateCode: string;
}

const CONFIG_VARIABLES = [
  "ALIYUN_ACCESS_KEY_ID",
  "ALIYUN_ACCESS_KEY_SECRET",
  "ALIYUN_SMS_SIGN_NAME",
] as const;

/**
 * The sign-in template (登录/注册模板) among the five Alibaba provides; its variables are code and min.
 * Listed in https://help.aliyun.com/zh/pnvs/user-guide/sms-authentication-service
 */
const DEFAULT_TEMPLATE_CODE = "100001";

/** Names of the variables still to be set, never their values */
export function getMissingSmsConfig(): string[] {
  return CONFIG_VARIABLES.filter((name) => !process.env[name]?.trim());
}

function getSmsConfig(): SmsConfig {
  const missing = getMissingSmsConfig();
  if (missing.length > 0) throw new Error(`SMS is not configured, missing: ${missing.join(", ")}`);
  const [accessKeyId, accessKeySecret, signName] = CONFIG_VARIABLES.map((name) => String(process.env[name]).trim());
  const templateCode = process.env.ALIYUN_SMS_TEMPLATE_CODE?.trim() || DEFAULT_TEMPLATE_CODE;
  return { accessKeyId, accessKeySecret, signName, templateCode };
}

/** The sender name (短信签名) our messages carry; every recipient sees it, so it is not a secret */
export const getSmsSignName = () => getSmsConfig().signName;

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

/** RFC 3986 encoding, which the signature requires; encodeURIComponent leaves !'()* alone */
const encode = (text: string) =>
  encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Signature V3 for a POST with an empty body: https://help.aliyun.com/zh/sdk/product-overview/v3-request-structure-and-signature */
export function signRequest(input: {
  accessKeyId: string;
  accessKeySecret: string;
  host: string;
  action: string;
  version: string;
  params: Record<string, string>;
  date: string;
  nonce: string;
}): { query: string; headers: Record<string, string> } {
  const query = Object.keys(input.params)
    .sort()
    .map((key) => `${encode(key)}=${encode(input.params[key])}`)
    .join("&");
  const signed: Record<string, string> = {
    host: input.host,
    "x-acs-action": input.action,
    "x-acs-content-sha256": sha256(""),
    "x-acs-date": input.date,
    "x-acs-signature-nonce": input.nonce,
    "x-acs-version": input.version,
  };
  const names = Object.keys(signed).sort();
  const canonicalHeaders = names.map((name) => `${name}:${signed[name]}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = ["POST", "/", query, canonicalHeaders, signedHeaders, signed["x-acs-content-sha256"]].join("\n");
  const signature = crypto
    .createHmac("sha256", input.accessKeySecret)
    .update(`${ALGORITHM}\n${sha256(canonicalRequest)}`)
    .digest("hex");
  // fetch sets host itself, to the same value
  const { host: _host, ...headers } = signed;
  return {
    query,
    headers: {
      ...headers,
      Authorization: `${ALGORITHM} Credential=${input.accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`,
    },
  };
}

interface AliyunReply {
  Code?: string;
  Message?: string;
  Model?: { VerifyResult?: string };
}

/** Alibaba's reply, or null when it could not be reached (the call may still have gone through) */
async function callAliyun(config: SmsConfig, action: string, params: Record<string, string>): Promise<AliyunReply | null> {
  const { query, headers } = signRequest({
    ...config,
    host: ENDPOINT,
    action,
    version: API_VERSION,
    params,
    date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    nonce: crypto.randomUUID(),
  });
  try {
    const resp = await fetch(`https://${ENDPOINT}/?${query}`, {
      method: "POST",
      headers: { ...headers, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    return (await resp.json()) as AliyunReply;
  } catch (error) {
    // Only the error's name: the request URL holds the phone number
    console.warn(`[sms] ${action} failed:`, (error as Error)?.name);
    return null;
  }
}

export type SendResult = "sent" | "invalid_phone" | "limited" | "refused" | "unreachable";

export async function sendSmsCode(phone: string): Promise<SendResult> {
  const config = getSmsConfig();
  const reply = await callAliyun(config, "SendSmsVerifyCode", {
    PhoneNumber: phone,
    CountryCode: "86",
    SignName: config.signName,
    TemplateCode: config.templateCode,
    // ##code## is filled in by Alibaba, which is what lets it check the code later
    TemplateParam: JSON.stringify({ code: "##code##", min: String(CODE_VALID_MINUTES) }),
    CodeLength: String(CODE_LENGTH),
    CodeType: "1",
    ValidTime: String(CODE_VALID_MINUTES * 60),
    Interval: String(RESEND_SECONDS),
    ReturnVerifyCode: "false",
  });
  if (!reply) return "unreachable";
  const code = String(reply.Code || "");
  if (code === "OK") return "sent";
  console.warn("[sms] SendSmsVerifyCode refused:", code);
  if (code.includes("MOBILE_NUMBER_ILLEGAL") || code.startsWith("InvalidPhoneNumber")) return "invalid_phone";
  // Daily limit of the number, or sent again too soon
  if (code.includes("BUSINESS_LIMIT_CONTROL") || code.includes("FREQUENCY") || code.startsWith("LimitExceeded")) return "limited";
  return "refused";
}

export type CheckResult = "pass" | "wrong" | "unavailable";

export async function checkSmsCode(phone: string, smsCode: string): Promise<CheckResult> {
  const reply = await callAliyun(getSmsConfig(), "CheckSmsVerifyCode", {
    PhoneNumber: phone,
    CountryCode: "86",
    VerifyCode: smsCode,
  });
  if (!reply) return "unavailable";
  // Code only says the call worked; VerifyResult is the answer
  if (reply.Code === "OK") return reply.Model?.VerifyResult === "PASS" ? "pass" : "wrong";
  // Wrong, expired or replaced by a newer code
  if (reply.Code === "isv.ValidateFail") return "wrong";
  console.warn("[sms] CheckSmsVerifyCode refused:", reply.Code);
  return "unavailable";
}
