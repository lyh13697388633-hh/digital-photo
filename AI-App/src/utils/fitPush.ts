import type { DeviceApi } from "../device/api";
import { FIT_CACHE_GALLERY } from "../device/api";
import { fitToScreen } from "./imageFit";

/** Bare original file name: the firmware only parses plain names reliably. */
export function fittedName(path: string): string {
  return path.split("/").pop() || path;
}

export function fittedPath(path: string): string {
  return `/gallerys/${FIT_CACHE_GALLERY}/${fittedName(path)}`;
}

export async function cachedFitted(api: DeviceApi): Promise<Set<string>> {
  const images = await api.gallery(FIT_CACHE_GALLERY).catch(() => []);
  return new Set(images.map((i) => i.name));
}

export async function fitToCache(
  api: DeviceApi,
  path: string,
  have?: Set<string>,
): Promise<string> {
  const target = fittedPath(path);
  if (have?.has(target)) return target;

  // expo-file-system has no timeout, so wake/keep the frame link warm first.
  await api.whistle().catch(() => undefined);
  const fs = await import("expo-file-system");
  const t0 = Date.now();
  const dest = new fs.File(fs.Paths.cache, `src_${Date.now()}.jpg`);
  const downloaded = await fs.File.downloadFileAsync(api.imageUrl(path), dest);
  const t1 = Date.now();
  const fitted = await fitToScreen(downloaded.uri, "cover");
  const t2 = Date.now();
  await api.ensureGallery(FIT_CACHE_GALLERY);
  await api.uploadImages(FIT_CACHE_GALLERY, [
    { uri: fitted, name: fittedName(path), size: 0 },
  ]);
  const kb = (n?: number | null) => `${((n ?? 0) / 1024).toFixed(0)}KB`;
  console.log(
    `[push] ${fittedName(path)} 下载 ${kb(downloaded.size)} ${t1 - t0}ms · 裁剪 ${t2 - t1}ms · ` +
      `上传 ${kb(new fs.File(fitted).size)} ${Date.now() - t2}ms · 合计 ${Date.now() - t0}ms`,
  );
  return target;
}
