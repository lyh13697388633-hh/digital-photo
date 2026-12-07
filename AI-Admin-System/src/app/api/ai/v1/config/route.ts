import { NextResponse } from "next/server";
import { aiConfig } from "@/lib/ai/config";
import { fail, snOf } from "@/lib/ai/http";
import { peekQuota } from "@/lib/ai/quota";
import { getProvider } from "@/lib/ai/registry";
import { ensureAiSettings } from "@/lib/ai/settings";
import type { ImageProvider } from "@/lib/ai/types";

/** Lets the App show which model serves it and how much free quota is left. */
export async function GET(request: Request) {
  await ensureAiSettings();
  const cfg = aiConfig();
  let provider: ImageProvider | null = null;
  try {
    provider = getProvider();
  } catch {
    provider = null;
  }

  try {
    const quota = await peekQuota(snOf(request));
    return NextResponse.json({
      ready: provider !== null,
      provider: provider?.id ?? cfg.provider,
      model: provider?.models.t2i ?? cfg.modelT2i,
      i2iModel: provider?.models.i2i ?? cfg.modelI2i,
      // 号码是入口的开关：没号码就没有任何可联系的东西，渠道单独配一半也没意义。
      rechargeContact: cfg.rechargeValue.trim()
        ? { kind: cfg.rechargeKind.trim() || null, value: cfg.rechargeValue.trim() }
        : null,
      quota,
    });
  } catch (error) {
    // A database outage must not be reported as "AI works fine".
    return fail(error);
  }
}
