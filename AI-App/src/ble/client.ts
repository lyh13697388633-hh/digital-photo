import { Platform } from "react-native";
import {
  BleManager,
  Device,
  ScanCallbackType,
  ScanMode,
  State,
} from "react-native-ble-plx";
import {
  ANDROID_MTU,
  CHAR_NOTIFY,
  CHAR_WAKE,
  CHAR_WRITE,
  MANUFACTURER_ID,
  SERVICE_HW,
  SERVICE_MAIN,
} from "./constants";
import type { BleCommand, BleNotification, GreetPayload } from "./constants";
import {
  FrameBuffer,
  bytesToBase64,
  chunkByMtu,
  encodeFrame,
  fromBase64,
  isCmdReply,
  isGreet,
  redactSecrets,
} from "./protocol";
import { t } from "../i18n";

/** The frame emits a greet every ~5s; after a long sleep the first one can be late. */
const GREET_TIMEOUT = 15000;
const CONNECT_TIMEOUT = 20000;
const DISCOVER_TIMEOUT = 6000;
const WAKE_ATTEMPTS = 3;
/** Stop retrying BLE before the user has been staring at a spinner for a minute. */
const WAKE_BUDGET = 55000;

export interface ScannedFrame {
  id: string;
  name: string;
  rssi: number;
}

export interface WakeFailure {
  msg: string;
  result: string;
}

export interface WakeOutcome {
  greet: GreetPayload | null;
  failure: WakeFailure | null;
}

const WIFI_FAILURE_RESULTS = new Set(["wifi_timeout", "wifi_auth_failed"]);

/**
 * Android/iOS expose manufacturer data with different offsets for the
 * 2-byte little-endian company id, so probe both plausible positions.
 */
function matchesManufacturer(base64?: string | null): boolean {
  if (!base64) return false;
  try {
    const binary = atob(base64);
    for (const offset of [0, 2]) {
      if (binary.length < offset + 2) continue;
      const id = binary.charCodeAt(offset) | (binary.charCodeAt(offset + 1) << 8);
      if (id === MANUFACTURER_ID) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export type BleAdapterStatus =
  | "unknown"
  | "on"
  | "off"
  | "unsupported"
  | "unauthorized";

function toAdapterStatus(state: State): BleAdapterStatus {
  switch (state) {
    case State.PoweredOn:
      return "on";
    case State.PoweredOff:
      return "off";
    case State.Unsupported:
      return "unsupported";
    case State.Unauthorized:
      return "unauthorized";
    default:
      return "unknown";
  }
}

/** Stored records carry the firmware's colon-less MAC; ble-plx needs colons. */
function normalizeId(id: string): string {
  const upper = id.toUpperCase();
  return upper.includes(":") ? upper : (upper.match(/.{2}/g) ?? []).join(":");
}

/** GATT discovery can stall on a stale service cache; never let the UI wait on it. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(t("蓝牙操作超时（{n} 秒）", { n: ms / 1000 }))),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class FrameConnection {
  readonly device: Device;
  private manager: BleManager;
  private buffer = new FrameBuffer();
  private notifySub: { remove: () => void } | null = null;
  mtu = ANDROID_MTU;

  constructor(manager: BleManager, device: Device) {
    this.manager = manager;
    this.device = device;
  }

  get id() {
    return this.device.id;
  }

  get name() {
    return this.device.name ?? "";
  }

  async prepare() {
    const t0 = Date.now();
    await this.device.discoverAllServicesAndCharacteristics();
    if (Platform.OS === "android") {
      try {
        await this.device.requestMTU(ANDROID_MTU);
        this.mtu = ANDROID_MTU;
      } catch (e) {
        this.mtu = 23;
        console.warn(`[ble] MTU 协商失败，退回 23 字节: ${(e as Error).message}`);
      }
    } else {
      this.mtu = 500;
    }
    console.log(`[ble] 服务发现完成 ${Date.now() - t0}ms · mtu=${this.mtu}`);
  }

  monitor(onNotify: (n: BleNotification) => void) {
    this.notifySub = this.device.monitorCharacteristicForService(
      SERVICE_MAIN,
      CHAR_NOTIFY,
      (error, characteristic) => {
        if (error) {
          console.warn(`[ble] FFF1 通知中断: ${error.message}（code ${error.errorCode}）`);
          return;
        }
        if (!characteristic?.value) return;
        const frames = this.buffer.push(fromBase64(characteristic.value));
        if (!frames.length) {
          console.log(`[ble] 收到 ${characteristic.value.length} 字节，但未凑成完整帧`);
        }
        for (const frame of frames) onNotify(frame);
      },
    );
  }

  async wake() {
    const t0 = Date.now();
    await this.device.writeCharacteristicWithResponseForService(SERVICE_HW, CHAR_WAKE, "AQ==");
    await new Promise((r) => setTimeout(r, 1));
    await this.device.writeCharacteristicWithResponseForService(SERVICE_HW, CHAR_WAKE, "AA==");
    console.log(`[ble] 唤醒写特征（F001 1→0）完成 ${Date.now() - t0}ms`);
  }

  async send(command: BleCommand) {
    const frame = encodeFrame(command);
    const chunks = chunkByMtu(frame, this.mtu);
    const t0 = Date.now();
    console.log(
      `[ble] → ${redactSecrets(command.cmd)} 帧 ${frame.length} 字节 / ${chunks.length} 片（mtu ${this.mtu}）`,
    );
    for (const chunk of chunks) {
      await this.device.writeCharacteristicWithResponseForService(
        SERVICE_MAIN,
        CHAR_WRITE,
        bytesToBase64(chunk),
      );
    }
    console.log(`[ble] → 写入完成 ${Date.now() - t0}ms`);
  }

  disconnect() {
    console.log(`[ble] 断开 ${this.device.id}`);
    this.notifySub?.remove();
    this.notifySub = null;
    this.manager.cancelDeviceConnection(this.device.id).catch(() => undefined);
  }
}

class FrameBleClient {
  private manager = new BleManager();
  private scanning = false;
  private wakeTask: Promise<WakeOutcome> | null = null;

  async status(): Promise<BleAdapterStatus> {
    try {
      return toAdapterStatus(await this.manager.state());
    } catch {
      return "unknown";
    }
  }

  onStatusChange(listener: (status: BleAdapterStatus) => void): () => void {
    const sub = this.manager.onStateChange((state) => listener(toAdapterStatus(state)), true);
    return () => sub?.remove();
  }

  /** Raises the system "allow Bluetooth?" dialog on Android; resolves false when declined. */
  async enable(): Promise<boolean> {
    try {
      await this.manager.enable();
      return true;
    } catch {
      return false;
    }
  }

  async scan(
    onFound: (frame: ScannedFrame) => void,
    onAdvert?: () => void,
  ): Promise<void> {
    this.scanning = true;
    const seen = new Set<string>();
    let samples = 0;
    console.log("[ble] 开始扫描（scanMode=LowLatency · callbackType=AllMatches）");
    return new Promise<void>((resolve, reject) => {
      this.manager
        .startDeviceScan(
          null,
          {
            allowDuplicates: false,
            // Without this the native side scans in LowPower mode, which can take
            // 10-30s to report a frame that is advertising every second.
            scanMode: ScanMode.LowLatency,
            callbackType: ScanCallbackType.AllMatches,
          },
          (error, device) => {
            if (error) {
              this.scanning = false;
              console.warn(`[ble] 扫描出错: ${error.message}（code ${error.errorCode}）`);
              reject(error);
              return;
            }
            if (!device || !this.scanning) return;
            onAdvert?.();
            if (!matchesManufacturer(device.manufacturerData)) {
              const named = /设备|frame|warp/i.test(device.name ?? "");
              if (named || samples++ < 5) {
                console.log(
                  `[ble] 非相框广播 ${device.id} name="${device.name ?? ""}" rssi=${device.rssi} mfg=${(device.manufacturerData ?? "").slice(0, 24)}`,
                );
              }
              return;
            }
            if (seen.has(device.id)) return;
            seen.add(device.id);
            console.log(`[ble] 命中相框 ${device.id} name="${device.name ?? ""}" rssi=${device.rssi}`);
            onFound({ id: device.id, name: device.name ?? t("未知设备"), rssi: device.rssi ?? 0 });
          },
        )
        .catch(reject);
    });
  }

  stopScan() {
    this.scanning = false;
    this.manager.stopDeviceScan().catch(() => undefined);
  }

  async connect(id: string): Promise<FrameConnection> {
    this.stopScan();
    return this.open(id);
  }

  /**
   * Cancel any half-open link first: Android happily reuses a broken GATT handle,
   * which makes the next attempt hang until it times out.
   */
  private async open(
    id: string,
    refreshGatt = false,
    timeout = CONNECT_TIMEOUT,
  ): Promise<FrameConnection> {
    const deviceId = normalizeId(id);
    const t0 = Date.now();
    console.log(`[ble] 连接 ${deviceId}（超时 ${timeout / 1000}s · refreshGatt=${refreshGatt}）`);
    await this.manager.cancelDeviceConnection(deviceId).catch(() => undefined);
    const device = await this.manager.connectToDevice(deviceId, {
      autoConnect: false,
      timeout,
      ...(refreshGatt ? { refreshGatt: "OnConnected" as const } : {}),
    });
    console.log(`[ble] GATT 已连接 ${Date.now() - t0}ms · 开始发现服务`);
    const conn = new FrameConnection(this.manager, device);
    try {
      await withTimeout(conn.prepare(), DISCOVER_TIMEOUT);
      console.log(`[ble] 数据通道就绪，共 ${Date.now() - t0}ms`);
      return conn;
    } catch (e) {
      console.warn(`[ble] 打开失败（${Date.now() - t0}ms）: ${(e as Error).message}`);
      conn.disconnect();
      // A stale service cache stalls discovery; one cache-bypassing retry settles it.
      if (!refreshGatt) {
        console.log("[ble] 疑似 GATT 服务缓存过期，清缓存重连一次");
        return this.open(id, true, timeout);
      }
      throw e;
    }
  }

  /**
   * Wake a sleeping frame and return the greet it reports. The greet carries the
   * frame's current IP, so this is also how a DHCP change is recovered.
   * Concurrent callers share one connection attempt.
   */
  wakeAndReadInfo(
    mac: string,
    onAttempt?: (attempt: number) => void,
  ): Promise<WakeOutcome> {
    if (!this.wakeTask) {
      this.wakeTask = this.doWakeAndRead(mac, onAttempt).finally(() => {
        this.wakeTask = null;
      });
    }
    return this.wakeTask;
  }

  private async doWakeAndRead(
    mac: string,
    onAttempt?: (attempt: number) => void,
  ): Promise<WakeOutcome> {
    const id = normalizeId(mac);
    const deadline = Date.now() + WAKE_BUDGET;
    let lastError: unknown;
    for (let attempt = 1; attempt <= WAKE_ATTEMPTS; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 5000) break;
      onAttempt?.(attempt);
      console.log(
        `[ble] 唤醒尝试 ${attempt}/${WAKE_ATTEMPTS} → ${id}（剩余 ${Math.round(remaining / 1000)}s）`,
      );
      try {
        const conn = await this.open(id, attempt > 1, Math.min(CONNECT_TIMEOUT, remaining));
        try {
          const signalBudget = Math.max(1000, Math.min(GREET_TIMEOUT, deadline - Date.now()));
          return await readWakeSignal(
            conn,
            async () => {
              await conn.wake();
              await conn.send({ cmd: "getInfo" });
            },
            signalBudget,
          );
        } finally {
          conn.disconnect();
        }
      } catch (e) {
        lastError = e;
        console.warn(`[ble] 唤醒尝试 ${attempt} 失败: ${(e as Error).message}`);
        const wait = Math.min(800, deadline - Date.now() - 5000);
        if (attempt < WAKE_ATTEMPTS && wait > 0) {
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    }
    console.warn("[ble] 唤醒失败：蓝牙连不上相框");
    throw lastError ?? new Error(t("蓝牙操作超时（{n} 秒）", { n: WAKE_BUDGET / 1000 }));
  }

  destroy() {
    this.stopScan();
    this.manager.destroy().catch(() => undefined);
  }
}

/** Subscribes before triggering, so the first greet or failure reply is not missed. */
function readWakeSignal(
  conn: FrameConnection,
  trigger: () => Promise<void>,
  timeoutMs = GREET_TIMEOUT,
): Promise<WakeOutcome> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failureTimer: ReturnType<typeof setTimeout> | undefined;
    let failure: WakeFailure | null = null;
    const finish = (outcome: WakeOutcome) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (failureTimer) clearTimeout(failureTimer);
      resolve(outcome);
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (failureTimer) clearTimeout(failureTimer);
      reject(error);
    };
    timer = setTimeout(() => {
      console.warn(`[ble] ${timeoutMs / 1000} 秒内没有收到 greet 或 Wi-Fi 失败结果`);
      finish(failure ? { greet: null, failure } : { greet: null, failure: null });
    }, timeoutMs);
    conn.monitor((n) => {
      if (isGreet(n)) {
        console.log(`[ble] ← greet ${JSON.stringify(n.data)}`);
        finish({ greet: n, failure: null });
        return;
      }
      if (isCmdReply(n) && WIFI_FAILURE_RESULTS.has(n.result)) {
        console.warn(`[ble] ← ${n.msg} result=${n.result}`);
        failure = { msg: n.msg, result: n.result };
        // A queued result can arrive just before the frame's own greet; give the
        // greet a moment to override it.
        if (!failureTimer) {
          failureTimer = setTimeout(() => {
            if (failure) finish({ greet: null, failure });
          }, 2500);
        }
        return;
      }
      console.log(`[ble] ← ${JSON.stringify(n)}`);
    });
    trigger().catch(fail);
  });
}

export const bleClient = new FrameBleClient();
