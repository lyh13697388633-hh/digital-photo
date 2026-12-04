import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { aiConfig } from "@/lib/ai/config";
import { ensureAiSettings } from "@/lib/ai/settings";
import { handleApiError } from "@/lib/api";
import { requireApiPermission } from "@/lib/auth/api-auth";
import { prisma } from "@/lib/prisma";

/** 设备台账：卖出并被开机使用看 activated，真用过 AI 看 used，付费客户看 paidTotal。 */
export async function GET(request: Request) {
  try {
    await requireApiPermission("ai:device:list");
    await ensureAiSettings();

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("pageSize") || "20", 10) || 20));
    const q = searchParams.get("q")?.trim();
    const state = searchParams.get("state")?.trim();

    const where: Prisma.AiDeviceWhereInput = {};
    if (q) where.sn = { contains: q.toUpperCase() };
    if (state === "ACTIVATED") where.activatedAt = { not: null };
    if (state === "UNACTIVATED") where.activatedAt = null;
    if (state === "BLOCKED") where.blocked = true;
    if (state === "USED_AI") {
      where.OR = [{ freeUsed: { gt: 0 } }, { paidUsed: { gt: 0 } }];
    }
    if (state === "PAID") where.paidTotal = { gt: 0 };

    const defaultFree = aiConfig().freeQuota;
    // The three cards are always global; the filtered count belongs to 共 N 条记录, so a
    // search box never makes the ledger look smaller than it is.
    const [total, list, activated, usedAi, recharged] = await Promise.all([
      prisma.aiDevice.count({ where }),
      prisma.aiDevice.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
      }),
      // 配对激活数就是卖出并被开机使用的台数，这是这条生意链的主指标。
      prisma.aiDevice.count({ where: { activatedAt: { not: null } } }),
      // 净消耗过额度才算用过：失败的图会退回，所以用过又退光的设备回到未使用。
      prisma.aiDevice.count({ where: { OR: [{ freeUsed: { gt: 0 } }, { paidUsed: { gt: 0 } }] } }),
      // 充值看累计发放而不是余额：付过钱就是充值用户，用完也不该改口。
      prisma.aiDevice.count({ where: { paidTotal: { gt: 0 } } }),
    ]);

    const rows = list.map((device) => {
      const freeTotal = device.freeTotal ?? defaultFree;
      const freeRemaining = Math.max(0, freeTotal - device.freeUsed);
      const paidRemaining = Math.max(0, device.paidTotal - device.paidUsed);
      return {
        sn: device.sn,
        usedAi: device.freeUsed > 0 || device.paidUsed > 0,
        recharged: device.paidTotal > 0,
        lastIp: device.lastIp,
        boardModel: device.boardModel,
        screenModel: device.screenModel,
        firmware: device.firmware,
        appVersion: device.appVersion,
        freeTotal,
        freeTotalOverridden: device.freeTotal !== null,
        freeUsed: device.freeUsed,
        paidTotal: device.paidTotal,
        paidUsed: device.paidUsed,
        freeRemaining,
        paidRemaining,
        remaining: freeRemaining + paidRemaining,
        blocked: device.blocked,
        note: device.note,
        grantCount: 0,
      };
    });

    const sns = rows.map((row) => row.sn);
    const grants = sns.length
      ? await prisma.aiCreditGrant.groupBy({ by: ["sn"], where: { sn: { in: sns } }, _count: { _all: true } })
      : [];
    const grantMap = new Map(grants.map((item) => [item.sn, item._count._all]));
    for (const row of rows) row.grantCount = grantMap.get(row.sn) ?? 0;

    return NextResponse.json({
      total,
      page,
      pageSize,
      defaultFree,
      list: rows,
      stats: {
        activated,
        usedAi,
        recharged,
      },
    });
  } catch (error) {
    return handleApiError(error, "查询设备台账失败");
  }
}
