import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

const K_BASE = "ai.apiBase";
const K_DEVICE = "ai.deviceId";
const K_CONSENT = "ai.consentAt";

/** Baked at build time from app.json's expo.extra.apiBaseUrl. */
const BUILT_IN_BASE =
  ((Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ?? "").replace(/\/+$/, "");

let apiBase: string | null = null;
let deviceId: string | null = null;
let consentAt: number | null = null;

/**
 * localhost and IPv4 literals are almost always a machine on the LAN without a
 * certificate, so those get http; anything else falls back to the production default.
 */
const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4 = new RegExp(`^${OCTET}(\\.${OCTET}){3}$`);
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
const IPV6 = /^\[[0-9a-f:.]+\]$/i;
/** `192.168.10` and `300.1.1.1` both satisfy DOMAIN, so an all-digit host gets IPv4 rules only. */
const ALL_DIGITS = /^\d+(\.\d+)*$/;

function splitAuthority(authority: string): { host: string; port: string | null } {
  const end = authority.lastIndexOf("]");
  const colon = authority.indexOf(":", end === -1 ? 0 : end);
  return colon === -1 ? { host: authority, port: null } : { host: authority.slice(0, colon), port: authority.slice(colon + 1) };
}

/** `492.168.10.1:8081` is well-formed text but never reachable, so shape alone is not enough. */
function validAuthority(authority: string): boolean {
  const { host, port } = splitAuthority(authority);
  if (port !== null && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) return false;
  if (host === "localhost") return true;
  if (IPV6.test(host)) return true;
  if (ALL_DIGITS.test(host)) return IPV4.test(host);
  return IPV4.test(host) || DOMAIN.test(host);
}

function isLocalHost(authority: string): boolean {
  const { host } = splitAuthority(authority);
  return host === "localhost" || IPV4.test(host);
}

export type ApiBaseResult = { ok: true; value: string } | { ok: false };

/**
 * Accepts a full URL or a bare `host[:port]`. Guessing a scheme for junk is what turned a
 * full-width colon into `https://http：//...` and left the user staring at "服务未就绪"
 * with no way to find out why, so an unusable input now fails loudly instead.
 */
export function parseApiBase(raw: string): ApiBaseResult {
  // A Chinese IME produces a full-width colon, which defeats the scheme check below.
  const base = raw.trim().replace(/：/g, ":").replace(/\/+$/, "");
  if (!base) return { ok: true, value: "" };
  const hasScheme = /^https?:\/\//i.test(base);
  const authority = hasScheme ? base.replace(/^https?:\/\//i, "").split(/[/?#]/)[0] : base;
  if (!validAuthority(authority)) return { ok: false };
  if (hasScheme) return { ok: true, value: base };
  return { ok: true, value: `${isLocalHost(authority) ? "http" : "https"}://${base}` };
}

/**
 * The only identity an anonymous install has, and the key the server counts its
 * free allowance against. Not a secret: reinstalling mints a new one.
 */
function mintDeviceId(): string {
  const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `${Date.now().toString(36)}${rand()}${rand()}`.slice(0, 32);
}

export async function initAiSettings(): Promise<void> {
  const [storedBase, storedDevice, storedConsent] = await Promise.all([
    AsyncStorage.getItem(K_BASE),
    AsyncStorage.getItem(K_DEVICE),
    AsyncStorage.getItem(K_CONSENT),
  ]);
  // An unusable stored address counts as unset, so the app reports "not configured"
  // instead of quietly sending requests to a broken host.
  const parsedBase = storedBase ? parseApiBase(storedBase) : { ok: true as const, value: "" };
  apiBase = parsedBase.ok && parsedBase.value ? parsedBase.value : null;
  consentAt = storedConsent ? Number(storedConsent) || Date.now() : null;
  if (storedDevice) {
    deviceId = storedDevice;
  } else {
    deviceId = mintDeviceId();
    await AsyncStorage.setItem(K_DEVICE, deviceId);
  }
}

export function getApiBase(): string {
  return apiBase ?? BUILT_IN_BASE;
}

/** The locally stored override only, so the settings field can show "unset" separately. */
export function getApiBaseOverride(): string {
  return apiBase ?? "";
}

export function isApiConfigured(): boolean {
  return getApiBase().length > 0;
}

export function getDeviceId(): string {
  return deviceId ?? "unknown-device";
}

/** Empty string clears the override and falls back to the build-time address. */
export async function setApiBase(raw: string): Promise<ApiBaseResult> {
  const parsed = parseApiBase(raw);
  if (!parsed.ok) return parsed;
  apiBase = parsed.value;
  if (apiBase) await AsyncStorage.setItem(K_BASE, apiBase);
  else await AsyncStorage.removeItem(K_BASE);
  return parsed;
}

/** Store 5.1.1: text and photos leave the device, so the first send needs an explicit yes. */
export function hasAiConsent(): boolean {
  return consentAt !== null;
}

export async function grantAiConsent(): Promise<void> {
  consentAt = Date.now();
  await AsyncStorage.setItem(K_CONSENT, String(consentAt));
}
