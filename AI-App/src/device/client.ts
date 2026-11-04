import axios, { AxiosInstance } from "axios";

const DEVICE_TIMEOUT = 8000;
const KEEPALIVE_INTERVAL = 40000;

const lastActive = new Map<string, number>();

/**
 * Waking a sleeping frame can take tens of seconds, so nothing here blocks a
 * request waiting for it. The connection state machine in DeviceProvider owns
 * recovery; this interceptor only fires a non-blocking whistle to keep the HTTP
 * channel warm while the frame is awake (firmware drops it after `max_idle`).
 */
export function deviceClient(ip: string, token?: string): AxiosInstance {
  const base = `http://${ip}`;
  const client = axios.create({
    baseURL: base,
    timeout: DEVICE_TIMEOUT,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  client.interceptors.request.use((config) => {
    const last = lastActive.get(ip) ?? 0;
    if (Date.now() - last > KEEPALIVE_INTERVAL && config.url !== "/whistle") {
      void axios.get(`${base}/whistle`, { timeout: 2000 }).catch(() => undefined);
    }
    return config;
  });

  client.interceptors.response.use(
    (response) => {
      lastActive.set(ip, Date.now());
      return response;
    },
    (error) => {
      lastActive.set(ip, Date.now());
      return Promise.reject(error);
    },
  );

  return client;
}
