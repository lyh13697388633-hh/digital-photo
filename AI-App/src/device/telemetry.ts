import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { getCurrentSn, loadDevices } from "../store/devices";

const K_DEVICE = "app.deviceId";
const K_ACTIVATED = "app.activatedSns";

/** Baked at build time from app.json's expo.extra.apiBaseUrl; empty means reporting is off. */
const API_BASE = (
  (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ?? ""
).replace(/\/+$/, "");

let deviceId: string | null = null;

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * The only identity an anonymous install has. Not a secret: reinstalling mints a new one.
 */
function mintDeviceId(): string {
  const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `${Date.now().toString(36)}${rand()}${rand()}`.slice(0, 32);
}

export async function initTelemetry(): Promise<void> {
  const stored = await AsyncStorage.getItem(K_DEVICE);
  if (stored) {
    deviceId = stored;
    return;
  }
  deviceId = mintDeviceId();
  await AsyncStorage.setItem(K_DEVICE, deviceId);
}

/**
 * Pairing is the event that proves a frame left the warehouse, so this is what feeds the
 * sold-unit count. It must never fail the pairing flow: the frame is already configured
 * by then, and a phone with no signal is not a reason to tell the user pairing broke.
 * Anything unreported is retried on the next start, so an offline pairing still lands.
 *
 * The route still says `/api/ai/` because that is where the inventory endpoint lives in
 * the admin service; the app no longer has any AI feature.
 */
export async function reportPairing(info: {
  sn: string;
  boardModel?: string;
  screenModel?: string;
  firmware?: string;
}): Promise<boolean> {
  if (!API_BASE) return false;
  try {
    const res = await fetch(`${API_BASE}/api/ai/v1/devices/activate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Id": deviceId ?? "unknown-device",
        "X-Device-Sn": info.sn,
      },
      body: JSON.stringify({ ...info, appVersion: Constants.expoConfig?.version ?? null }),
    });
    // fetch does not reject on 4xx/5xx, and the activation route throttles per IP, so a
    // rejected call must stay unreported or the sold-unit count silently loses this frame.
    if (!res.ok) return false;
    const done = await readJson<string[]>(K_ACTIVATED, []);
    if (!done.includes(info.sn)) {
      await AsyncStorage.setItem(K_ACTIVATED, JSON.stringify([...done, info.sn]));
    }
    return true;
  } catch {
    return false;
  }
}

/** Called at boot: frames paired while offline get reported once the network is back. */
export async function retryPendingActivations(): Promise<void> {
  if (!API_BASE) return;
  const [devices, done] = await Promise.all([loadDevices(), readJson<string[]>(K_ACTIVATED, [])]);
  const current = await getCurrentSn();
  const pending = devices.filter((d) => !done.includes(d.sn));
  if (current) pending.sort((a, b) => (a.sn === current ? -1 : b.sn === current ? 1 : 0));
  for (const device of pending.slice(0, 3)) {
    if (await reportPairing({ sn: device.sn, firmware: device.version })) continue;
    // One unreachable attempt is enough for this boot; the rest stay queued.
    break;
  }
}
