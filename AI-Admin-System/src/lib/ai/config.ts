const DEFAULTS = {
  provider: "dashscope",
  host: "https://ws-zz6qyyvsb8a0htde.cn-beijing.maas.aliyuncs.com",
  modelT2i: "qwen-image-2.1-turbo",
  modelI2i: "qwen-image-2.1-turbo",
  size: "1200*1600",
  freeQuota: 10,
  ipDailyLimit: 30,
  globalDailyLimit: 500,
  maxPromptChars: 500,
  maxReferenceMb: 10,
  rechargeKind: "",
  rechargeValue: "",
};

function num(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export interface AiConfig {
  provider: string;
  apiKey: string;
  host: string;
  modelT2i: string;
  modelI2i: string;
  size: string;
  watermark: boolean;
  freeQuota: number;
  requireProvisioned: boolean;
  ipDailyLimit: number;
  globalDailyLimit: number;
  maxPromptChars: number;
  maxReferenceBytes: number;
  rechargeKind: string;
  rechargeValue: string;
}

/**
 * The columns of `ai_setting` that shadow an environment variable. A field is null when
 * the panel never set it, which is also the state after "恢复跟随" — not the same as 0.
 */
export interface AiSettingOverrides {
  freeQuota: number | null;
  requireProvisioned: boolean | null;
  ipDailyLimit: number | null;
  globalDailyLimit: number | null;
  modelT2i: string | null;
  modelI2i: string | null;
  rechargeKind: string | null;
  rechargeValue: string | null;
}

let cached: AiConfig | null = null;
let overrides: AiSettingOverrides | null = null;

/** The environment layer, read once per process: what a column set to NULL falls back to. */
export function aiEnvConfig(): AiConfig {
  return {
    provider: process.env.AI_PROVIDER ?? DEFAULTS.provider,
    apiKey: process.env.DASHSCOPE_API_KEY ?? "",
    host: (process.env.DASHSCOPE_HOST ?? DEFAULTS.host).replace(/\/+$/, ""),
    modelT2i: process.env.AI_MODEL_T2I ?? DEFAULTS.modelT2i,
    modelI2i: process.env.AI_MODEL_I2I ?? DEFAULTS.modelI2i,
    size: process.env.AI_IMAGE_SIZE ?? DEFAULTS.size,
    watermark: process.env.AI_WATERMARK === "true",
    freeQuota: num(process.env.AI_FREE_QUOTA, DEFAULTS.freeQuota),
    requireProvisioned: process.env.AI_REQUIRE_PROVISIONED === "true",
    ipDailyLimit: num(process.env.AI_IP_DAILY_LIMIT, DEFAULTS.ipDailyLimit),
    globalDailyLimit: num(process.env.AI_GLOBAL_DAILY_LIMIT, DEFAULTS.globalDailyLimit),
    maxPromptChars: num(process.env.AI_MAX_PROMPT_CHARS, DEFAULTS.maxPromptChars),
    maxReferenceBytes: num(process.env.AI_MAX_REFERENCE_MB, DEFAULTS.maxReferenceMb) * 1024 * 1024,
    rechargeKind: process.env.AI_RECHARGE_CONTACT_KIND ?? DEFAULTS.rechargeKind,
    rechargeValue: process.env.AI_RECHARGE_CONTACT_VALUE ?? DEFAULTS.rechargeValue,
  };
}

/** Zero is a legal global allowance here ("stop handing out free pictures"), unlike the env parser. */
function override<T>(value: T | null | undefined, fallback: T): T {
  return value === null || value === undefined ? fallback : value;
}

function text(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

export function aiConfig(): AiConfig {
  if (cached) return cached;
  const env = aiEnvConfig();
  cached = {
    ...env,
    freeQuota: override(overrides?.freeQuota, env.freeQuota),
    requireProvisioned: override(overrides?.requireProvisioned, env.requireProvisioned),
    ipDailyLimit: override(overrides?.ipDailyLimit, env.ipDailyLimit),
    globalDailyLimit: override(overrides?.globalDailyLimit, env.globalDailyLimit),
    modelT2i: text(overrides?.modelT2i, env.modelT2i),
    modelI2i: text(overrides?.modelI2i, env.modelI2i),
    rechargeKind: text(overrides?.rechargeKind, env.rechargeKind),
    rechargeValue: text(overrides?.rechargeValue, env.rechargeValue),
  };
  return cached;
}

/** Called by the settings loader; dropping the memo is what makes a saved value take effect. */
export function applyAiSettings(row: AiSettingOverrides | null): void {
  overrides = row;
  cached = null;
}

export function aiSettingOverrides(): AiSettingOverrides | null {
  return overrides;
}
