import { NextResponse } from "next/server";
import { OperType } from "@/generated/prisma/client";
import { describeAiSettings } from "@/lib/ai/settings";
import { handleApiError } from "@/lib/api";
import { requireApiPermission } from "@/lib/auth/api-auth";
import { logOperation } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { settingPatchSchema } from "@/lib/validators/ai";

const LABELS: Record<string, string> = {
  freeQuota: "默认免费次数",
  requireProvisioned: "仅限出厂设备",
  ipDailyLimit: "单 IP 每日上限",
  globalDailyLimit: "全站每日总量",
  modelT2i: "文生图模型",
  modelI2i: "图生图模型",
  rechargeKind: "充值联系方式",
  rechargeValue: "充值号码/账号",
};

/**
 * .env and the saved value are listed side by side on purpose: anything that only exists in
 * .env cannot be edited here, and the operator has to be able to tell the two apart.
 */
export async function GET() {
  try {
    await requireApiPermission("ai:setting:list");
    const { fields, loaded } = await describeAiSettings();
    const row = await prisma.aiSetting.findUnique({
      where: { id: 1 },
      select: { updatedBy: true, updatedAt: true },
    });
    return NextResponse.json({
      fields,
      // Surfaced instead of swallowed: if the row could not be read, the page must not
      // present the .env fallbacks as live values.
      reading: loaded,
      updatedBy: row?.updatedBy ?? null,
      updatedAt: row?.updatedAt ? row.updatedAt.toLocaleString("zh-CN") : null,
    });
  } catch (error) {
    return handleApiError(error, "读取 AI 参数失败");
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireApiPermission("ai:setting:update");
    const body = settingPatchSchema.parse(await request.json());

    // null is a real value here ("follow .env again"), so absent keys stay untouched.
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined) data[key] = value;
    }

    const row = await prisma.aiSetting.upsert({
      where: { id: 1 },
      update: { ...data, updatedBy: user.username },
      create: { id: 1, ...data, updatedBy: user.username },
    });

    const changed = Object.entries(data)
      .map(([key, value]) => `${LABELS[key] ?? key}=${value === null ? "跟随 .env" : String(value)}`)
      .join("、");

    // Re-reading is what applies the change to this process; no restart involved.
    const { fields } = await describeAiSettings();

    console.info(`[ai] settings by=${user.username} ${changed}`);
    await logOperation({
      request,
      module: "AI 参数",
      operType: OperType.UPDATE,
      description: `修改 AI 全局参数: ${changed}`,
      requestParam: JSON.stringify(data),
    });

    return NextResponse.json({
      message: `已保存并生效：${changed}`,
      fields,
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt.toLocaleString("zh-CN"),
    });
  } catch (error) {
    return handleApiError(error, "保存 AI 参数失败");
  }
}
