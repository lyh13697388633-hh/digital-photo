import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import axios from "axios";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { bleClient } from "../ble/client";
import type { WakeOutcome } from "../ble/client";
import { DeviceApi } from "../device/api";
import type { DeviceInfo } from "../device/types";
import { t } from "../i18n";
import {
  DeviceRecord,
  getCurrentSn,
  loadDevices,
  removeDevice,
  saveDevice,
  setCurrentSn,
} from "../store/devices";

export type DeviceConnection =
  | "unknown"
  | "probing"
  | "waking"
  | "online"
  | "offline"
  | "needs-pairing";

export type ConnectionIssue =
  | "bluetooth-off"
  | "bluetooth-unsupported"
  | "bluetooth-denied"
  | "frame-not-found"
  | "wifi-failed"
  | "no-ip"
  | "not-online"
  | "no-bt-mac"
  | null;

const PROBE_TIMEOUT = 2000;
/** The frame needs 20–30s to bring its Wi-Fi stack back after a BLE wake. */
const WAKE_POLL_BUDGET = 30000;
const WAKE_POLL_INTERVAL = 1500;
/** A frame confirmed online this recently does not need another probe round trip. */
const ONLINE_GRACE = 20000;
/** Re-check a stale frame state when the app comes back to the foreground. */
const FOREGROUND_REFRESH_AFTER = 30000;
/** Default max_idle is 60s; 30s leaves margin for JS timer jitter. */
const FOREGROUND_WHISTLE_INTERVAL = 30000;

function probe(ip: string): Promise<boolean> {
  if (!ip) return Promise.resolve(false);
  return axios
    .get(`http://${ip}/whistle`, { timeout: PROBE_TIMEOUT })
    .then(() => true)
    .catch(() => false);
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function classifyWakeError(message: string): ConnectionIssue {
  const m = message.toLowerCase();
  if (m.includes("powered off") || m.includes("not powered")) return "bluetooth-off";
  if (m.includes("unauthorized") || m.includes("permission")) return "bluetooth-denied";
  if (m.includes("unsupported")) return "bluetooth-unsupported";
  return "frame-not-found";
}

interface DeviceContextValue {
  devices: DeviceRecord[];
  current: DeviceRecord | null;
  api: DeviceApi | null;
  ready: boolean;
  connection: DeviceConnection;
  connectionIssue: ConnectionIssue;
  lastSyncAt: number | null;
  /** BLE wake attempt currently in flight (1-based); 0 when not waking. */
  wakeAttempt: number;
  setCurrent: (sn: string) => Promise<void>;
  upsert: (patch: Partial<DeviceRecord> & { sn: string }) => Promise<void>;
  remove: (sn: string) => Promise<void>;
  refreshConnection: () => Promise<void>;
  notifyDeviceOnline: () => void;
  notifyDeviceOffline: () => void;
}

const DeviceContext = createContext<DeviceContextValue | null>(null);

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [currentSn, setCurrentSnState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [connection, setConnection] = useState<DeviceConnection>("unknown");
  const [connectionIssue, setConnectionIssue] = useState<ConnectionIssue>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [wakeAttempt, setWakeAttempt] = useState(0);
  const [appActive, setAppActive] = useState(
    AppState.currentState !== "background" && AppState.currentState !== "inactive",
  );

  useEffect(() => {
    (async () => {
      const list = await loadDevices();
      const sn = await getCurrentSn();
      setDevices(list);
      setCurrentSnState(sn && list.some((d) => d.sn === sn) ? sn : list[0]?.sn ?? null);
      setReady(true);
    })();
  }, []);

  const current = useMemo(
    () => devices.find((d) => d.sn === currentSn) ?? null,
    [devices, currentSn],
  );

  const api = useMemo(
    () => (current ? new DeviceApi(current.ip, current.token) : null),
    [current?.ip, current?.sn, current?.token],
  );

  const currentRef = useRef<DeviceRecord | null>(null);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  const connRef = useRef<DeviceConnection>("unknown");
  const applyConnection = useCallback((next: DeviceConnection, why: string) => {
    if (connRef.current !== next) console.log(`[conn] ${connRef.current} → ${next} · ${why}`);
    connRef.current = next;
    setConnection(next);
  }, []);

  const setCurrent = useCallback(async (sn: string) => {
    await setCurrentSn(sn);
    setCurrentSnState(sn);
  }, []);

  const upsert = useCallback(async (patch: Partial<DeviceRecord> & { sn: string }) => {
    await saveDevice(patch);
    setDevices((prev) => {
      const idx = prev.findIndex((d) => d.sn === patch.sn);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return next;
      }
      return [
        ...prev,
        {
          name: t("未命名设备"),
          ip: "",
          version: "",
          battery: 0,
          lastSeen: Date.now(),
          ...patch,
        },
      ];
    });
    setCurrentSnState((prev) => prev ?? patch.sn);
  }, []);

  const remove = useCallback(async (sn: string) => {
    await removeDevice(sn);
    setDevices((prev) => prev.filter((d) => d.sn !== sn));
    setCurrentSnState((prev) => (prev === sn ? null : prev));
  }, []);

  const markOnline = useCallback(
    async (record: DeviceRecord, ip: string, info: DeviceInfo) => {
      await upsert({
        sn: record.sn,
        name: info.name,
        ip,
        version: info.version,
        battery: info.battery,
        btMac: info.bt_mac || record.btMac,
        lastSsid: info.sta_ssid || record.lastSsid,
        lastSeen: Date.now(),
      });
      queryClient.setQueryData(["deviceInfo", record.sn], info);
      queryClient.invalidateQueries({ queryKey: ["albums", record.sn] });
      queryClient.invalidateQueries({ queryKey: ["gallery", record.sn] });
      queryClient.invalidateQueries({ queryKey: ["playlist", record.sn] });
      applyConnection("online", `deviceInfo @ ${ip}`);
      setConnectionIssue(null);
      setLastSyncAt(Date.now());
      lastSyncRef.current = Date.now();
      setWakeAttempt(0);
    },
    [queryClient, upsert, applyConnection],
  );

  const connectViaIp = useCallback(
    async (record: DeviceRecord, ip: string): Promise<boolean> => {
      const info = await new DeviceApi(ip, record.token).deviceInfo().catch(() => null);
      if (!info) return false;
      await markOnline(record, info.sta_ip || ip, info);
      return true;
    },
    [markOnline],
  );

  const refreshTask = useRef<Promise<void> | null>(null);
  const lastSyncRef = useRef<number | null>(null);

  /**
   * Recover the frame's HTTP channel: probe the stored address, otherwise wake
   * over BLE and take the address from the greet — the frame may have been
   * re-leased a new IP while it slept.
   */
  const refreshConnection = useCallback((): Promise<void> => {
    if (refreshTask.current) return refreshTask.current;
    const record = currentRef.current;
    if (!record?.ip) return Promise.resolve();
    if (
      connRef.current === "online" &&
      Date.now() - (lastSyncRef.current ?? 0) < ONLINE_GRACE
    ) {
      return Promise.resolve();
    }

    const task = (async () => {
      setConnectionIssue(null);
      applyConnection("probing", `探测 ${record.ip}`);
      setWakeAttempt(0);
      if ((await probe(record.ip)) && (await connectViaIp(record, record.ip))) return;

      const adapter = await bleClient.status();
      if (adapter === "off") {
        setConnectionIssue("bluetooth-off");
        applyConnection("offline", "蓝牙未开启");
        return;
      }
      if (adapter === "unsupported" || adapter === "unauthorized") {
        setConnectionIssue(
          adapter === "unsupported" ? "bluetooth-unsupported" : "bluetooth-denied",
        );
        applyConnection("offline", `蓝牙状态 ${adapter}`);
        return;
      }

      applyConnection("waking", `${record.ip} 不通，走蓝牙唤醒 ${record.btMac ?? "（无 MAC）"}`);
      let wake: WakeOutcome | null = null;
      let wifiFailure: string | null = null;
      if (record.btMac) {
        try {
          wake = await bleClient.wakeAndReadInfo(record.btMac, (attempt) =>
            setWakeAttempt(attempt),
          );
          wifiFailure = wake.failure?.result ?? null;
        } catch (e) {
          const message = (e as Error).message;
          console.warn(`[conn] 蓝牙唤醒失败: ${message}`);
          setConnectionIssue(classifyWakeError(message));
        }
      } else {
        setConnectionIssue("no-bt-mac");
      }
      setWakeAttempt(0);

      if (wifiFailure) {
        setConnectionIssue("wifi-failed");
        applyConnection("needs-pairing", `相框 Wi-Fi 连接失败: ${wifiFailure}`);
        return;
      }
      const greet = wake?.greet ?? null;
      if (greet && (!greet.data.sip || greet.data.sip === "0.0.0.0")) {
        setConnectionIssue("no-ip");
        applyConnection("needs-pairing", `greet 无 IP（sta=${greet.data.sta}）`);
        return;
      }
      const ip = greet?.data.sip || record.ip;
      if (greet && ip !== record.ip) {
        console.log(`[conn] 蓝牙 greet 报告新 IP ${record.ip} → ${ip}`);
        await upsert({ sn: record.sn, ip, battery: greet.data.batt, version: greet.data.ver });
      }

      const deadline = Date.now() + WAKE_POLL_BUDGET;
      while (Date.now() < deadline) {
        if ((await probe(ip)) && (await connectViaIp(record, ip))) return;
        await delay(WAKE_POLL_INTERVAL);
      }
      setConnectionIssue((prev) => prev ?? "not-online");
      applyConnection("offline", `${WAKE_POLL_BUDGET / 1000}s 内 ${ip} 没有响应`);
    })().finally(() => {
      refreshTask.current = null;
    });
    refreshTask.current = task;
    return task;
  }, [connectViaIp, upsert, applyConnection]);

  const notifyDeviceOnline = useCallback(() => {
    applyConnection("online", "deviceInfo 轮询成功");
    setConnectionIssue(null);
    setLastSyncAt(Date.now());
    lastSyncRef.current = Date.now();
  }, [applyConnection]);

  const notifyDeviceOffline = useCallback(() => {
    if (connRef.current === "probing" || connRef.current === "waking") return;
    applyConnection("offline", "deviceInfo 请求失败");
  }, [applyConnection]);

  useEffect(() => {
    if (!ready || connection !== "unknown") return;
    const record = currentRef.current;
    if (!record) return;
    if (!record.ip) {
      applyConnection("needs-pairing", "本地没有该设备的 IP");
      return;
    }
    void refreshConnection();
  }, [ready, connection, current?.sn, current?.ip, refreshConnection, applyConnection]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
      if (next !== "active") return;
      const state = connRef.current;
      if (state !== "online" && state !== "offline") return;
      if (Date.now() - (lastSyncRef.current ?? 0) < FOREGROUND_REFRESH_AFTER) return;
      void refreshConnection();
    });
    return () => sub.remove();
  }, [refreshConnection]);

  useEffect(() => {
    if (!appActive || connection !== "online" || !api) return;
    const timer = setInterval(() => {
      void api.whistle().catch((e) => {
        console.warn(`[conn] 前台 /whistle 失败: ${(e as Error).message}`);
      });
    }, FOREGROUND_WHISTLE_INTERVAL);
    return () => clearInterval(timer);
  }, [appActive, connection, api]);

  const value = useMemo(
    () => ({
      devices,
      current,
      api,
      ready,
      connection,
      connectionIssue,
      lastSyncAt,
      wakeAttempt,
      setCurrent,
      upsert,
      remove,
      refreshConnection,
      notifyDeviceOnline,
      notifyDeviceOffline,
    }),
    [
      devices,
      current,
      api,
      ready,
      connection,
      connectionIssue,
      lastSyncAt,
      wakeAttempt,
      setCurrent,
      upsert,
      remove,
      refreshConnection,
      notifyDeviceOnline,
      notifyDeviceOffline,
    ],
  );

  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevices(): DeviceContextValue {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error("useDevices must be used within DeviceProvider");
  return ctx;
}
