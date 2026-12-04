import { z } from "zod";

export const grantKindValues = ["FREE", "PAID"] as const;

export const grantSchema = z.object({
  kind: z.enum(grantKindValues, { message: "额度类型不正确" }),
  amount: z.coerce
    .number()
    .int("次数必须是整数")
    .refine((value) => value !== 0, "次数不能为 0")
    .refine((value) => Math.abs(value) <= 1000, "单次调整不能超过 1000"),
  reason: z.string().trim().min(1, "必须填写原因，方便日后对账").max(255),
});

export const devicePatchSchema = z.object({
  blocked: z.boolean().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  freeTotal: z.coerce
    .number()
    .int("免费额度必须是整数")
    .min(0, "免费额度不能为负")
    .max(100000)
    .nullable()
    .optional(),
});

export const deviceImportSchema = z.object({
  sns: z.array(z.string().trim()).min(1, "请至少粘贴一个序列号").max(5000, "单次最多导入 5000 个"),
  batchNo: z.string().trim().max(40).optional(),
});

export const ticketReplySchema = z.object({
  content: z.string().trim().min(1, "请输入回复内容").max(2000, "回复最多 2000 字"),
  grant: grantSchema.optional(),
});

export const ticketStatusSchema = z.object({
  status: z.enum(["OPEN", "REPLIED", "CLOSED"], { message: "状态不正确" }),
});

/**
 * null (or an emptied input) means "stop overriding, follow .env again". It has to be matched
 * before any coercion runs — `Number(null)` is 0, which would silently turn "follow" into
 * "no free allowance at all". 0 stays a legal explicit value.
 */
const followOr = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess(
    (value) => (value === "" ? null : value),
    z.union([z.null(), inner]),
  );

const followNumber = (min: number, max: number, label: string) =>
  followOr(
    z.coerce
      .number()
      .int(`${label}必须是整数`)
      .min(min, `${label}不能小于 ${min}`)
      .max(max, `${label}不能大于 ${max}`),
  );

const followText = (maxLength: number, label: string) =>
  followOr(z.string().trim().min(1, `${label}不能是空字符串`).max(maxLength, `${label}最长 ${maxLength} 字符`));

export const settingPatchSchema = z
  .object({
    freeQuota: followNumber(0, 100000, "默认免费次数").optional(),
    requireProvisioned: followOr(z.boolean({ message: "开关取值不正确" })).optional(),
    ipDailyLimit: followNumber(1, 1000000, "单 IP 每日上限").optional(),
    globalDailyLimit: followNumber(1, 1000000, "全站每日总量").optional(),
    modelT2i: followText(80, "模型名").optional(),
    modelI2i: followText(80, "模型名").optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "没有需要保存的参数" });

