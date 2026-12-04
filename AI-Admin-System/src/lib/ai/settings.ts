import { prisma } from "@/lib/prisma";
import { aiConfig, aiEnvConfig, applyAiSettings, type AiSettingOverrides } from "./config";

let loaded = false;

const FIELDS = [
  {
    key: "freeQuota",
    label: "每台相框默认免费次数",
    envVar: "AI_FREE_QUOTA",
    type: "number",
    hint: "只影响没有单独设过免费额度的设备。台账里设过值的设备仍然用它自己的数字。",
  },
  {
    key: "requireProvisioned",
    label: "只允许出厂清单内的设备出图",
    envVar: "AI_REQUIRE_PROVISIONED",
    type: "bool",
    hint: "开启后未导入的序列号会被拒。漏录的真客户也用不了，开启前确认清单已导入。",
  },
  {
    key: "ipDailyLimit",
    label: "单 IP 每日上限",
    envVar: "AI_IP_DAILY_LIMIT",
    type: "number",
    hint: "序列号由 App 自报，这一层与设备无关，用来挡同一网络的脚本。",
  },
  {
    key: "globalDailyLimit",
    label: "全站每日总量熔断",
    envVar: "AI_GLOBAL_DAILY_LIMIT",
    type: "number",
    hint: "到量后所有人都出不了图，用来保厂商账户余额。",
  },
  {
    key: "modelT2i",
    label: "文生图模型",
    envVar: "AI_MODEL_T2I",
    type: "text",
    hint: "改这里后新任务用新模型；进行中的任务仍按提交时的模型轮询。",
  },
  {
    key: "modelI2i",
    label: "图生图模型",
    envVar: "AI_MODEL_I2I",
    type: "text",
    hint: "厂商不一定两个模型都支持，先用一张参考图验一次再发布。",
  },
] as const satisfies readonly {
  key: keyof AiSettingOverrides;
  label: string;
  envVar: string;
  type: "number" | "bool" | "text";
  hint: string;
}[];

export type AiSettingKey = (typeof FIELDS)[number]["key"];

export interface AiSettingField {
  key: AiSettingKey;
  label: string;
  envVar: string;
  type: "number" | "bool" | "text";
  hint: string;
  /** What .env resolves to for this process; a saved value shadows it. */
  envValue: string | number | boolean;
  /** null = the panel has never set it (or was reset to follow .env). */
  savedValue: string | number | boolean | null;
  effectiveValue: string | number | boolean;
  source: "db" | "env";
}

function toOverrides(row: AiSettingOverrides | null): AiSettingOverrides {
  return {
    freeQuota: row?.freeQuota ?? null,
    requireProvisioned: row?.requireProvisioned ?? null,
    ipDailyLimit: row?.ipDailyLimit ?? null,
    globalDailyLimit: row?.globalDailyLimit ?? null,
    modelT2i: row?.modelT2i ?? null,
    modelI2i: row?.modelI2i ?? null,
  };
}

async function load(): Promise<void> {
  try {
    const row = await prisma.aiSetting.findUnique({ where: { id: 1 } });
    applyAiSettings(row ? toOverrides(row) : null);
    loaded = true;
  } catch {
    // A failed read must not pin the config to .env for the rest of the process' life.
    loaded = false;
  }
}

/** Cheap enough to call from every AI route: one indexed row, then served from memory. */
export async function ensureAiSettings(): Promise<void> {
  if (loaded) return;
  await load();
}

export async function describeAiSettings(): Promise<{ fields: AiSettingField[]; loaded: boolean }> {
  let row: AiSettingOverrides | null = null;
  try {
    row = await prisma.aiSetting.findUnique({ where: { id: 1 } });
    applyAiSettings(row ? toOverrides(row) : null);
    loaded = true;
  } catch {
    loaded = false;
  }

  const env = aiEnvConfig();
  const live = aiConfig();
  const overrides = toOverrides(row);

  return {
    loaded,
    fields: FIELDS.map((field) => {
      const saved = overrides[field.key];
      return {
        ...field,
        envValue: env[field.key] as string | number | boolean,
        savedValue: saved,
        effectiveValue: live[field.key] as string | number | boolean,
        source: saved === null || (field.type === "text" && !String(saved).trim()) ? "env" : "db",
      };
    }),
  };
}
