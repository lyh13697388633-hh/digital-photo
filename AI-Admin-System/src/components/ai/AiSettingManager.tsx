"use client";

import { useCallback, useEffect, useState } from "react";

interface SettingField {
  key: string;
  label: string;
  envVar: string;
  type: "number" | "bool" | "text" | "select";
  options?: readonly string[];
  hint: string;
  envValue: string | number | boolean;
  savedValue: string | number | boolean | null;
  effectiveValue: string | number | boolean;
  source: "db" | "env";
}

const inputClass =
  "mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const primaryClass = "rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50";
const btnClass = "rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50";

/** Empty input means "follow .env", the same contract as the per-device free allowance. */
function toText(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

function display(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "开启" : "关闭";
  const text = String(value);
  return text.trim() ? text : "未配置";
}

export function AiSettingManager({ canUpdate }: { canUpdate: boolean }) {
  const [fields, setFields] = useState<SettingField[]>([]);
  const [initial, setInitial] = useState<Record<string, string>>({});
  const [form, setForm] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(true);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const apply = useCallback((data: { fields: SettingField[]; reading: boolean; updatedBy: string | null; updatedAt: string | null }) => {
    setFields(data.fields);
    setReading(data.reading);
    setUpdatedBy(data.updatedBy);
    setUpdatedAt(data.updatedAt);
    const map: Record<string, string> = {};
    for (const field of data.fields) map[field.key] = toText(field.savedValue);
    setInitial(map);
    setForm(map);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ai/settings");
      if (res.ok) {
        apply(await res.json());
        setError("");
      } else {
        setError(res.status === 401 ? "登录已过期，请重新登录后台" : `加载失败（${res.status}）`);
      }
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = Object.keys(form).filter((key) => form[key] !== initial[key]);

  async function submit() {
    if (!dirty.length) {
      setError("没有需要保存的改动");
      return;
    }
    const body: Record<string, unknown> = {};
    for (const field of fields) {
      if (!dirty.includes(field.key)) continue;
      const raw = (form[field.key] ?? "").trim();
      if (raw === "") body[field.key] = null;
      else if (field.type === "number") body[field.key] = Number(raw);
      else if (field.type === "bool") body[field.key] = raw === "true";
      else body[field.key] = raw;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/ai/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "保存失败");
        return;
      }
      apply({
        fields: data.fields,
        reading: true,
        updatedBy: data.updatedBy,
        updatedAt: data.updatedAt,
      });
      setMessage(data.message || "已保存");
    } finally {
      setSaving(false);
    }
  }

  async function revertAll() {
    const body: Record<string, unknown> = {};
    for (const field of fields) body[field.key] = null;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/ai/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "操作失败");
        return;
      }
      apply({ fields: data.fields, reading: true, updatedBy: data.updatedBy, updatedAt: data.updatedAt });
      setMessage("全部参数已改回跟随 .env");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">AI 全局参数</h1>
        <p className="mt-1 text-sm text-gray-500">
          这里改的内容保存后立即生效，不用重启服务。留空的项目跟随服务器 <code className="rounded bg-gray-100 px-1">.env</code>，
          想固定住就填数字。厂商密钥和调用地址仍然只在 <code className="rounded bg-gray-100 px-1">.env</code> 里，网页上看不到也改不了。
        </p>
      </div>

      {!reading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          数据库里的参数没读到，下表显示的生效值来自服务器 .env。
        </div>
      )}

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
      )}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50">
            <tr>
              {["参数", "生效值", ".env 兜底", "网页设定值（留空 = 跟随 .env）"].map((head) => (
                <th key={head} className="px-4 py-3 text-left font-medium text-gray-500">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {fields.map((field) => (
              <tr key={field.key}>
                <td className="px-4 py-3 align-top">
                  <div className="font-medium text-gray-900">{field.label}</div>
                  <div className="mt-0.5 text-xs text-gray-500">{field.hint}</div>
                  <div className="mt-1 text-xs text-gray-400">{field.envVar}</div>
                </td>
                <td className="px-4 py-3 align-top">
                  <span className="whitespace-pre-line break-words font-medium text-gray-900">
                    {display(field.effectiveValue)}
                  </span>
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                      field.source === "db" ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {field.source === "db" ? "网页设定" : "跟随 .env"}
                  </span>
                </td>
                <td className="whitespace-pre-line break-words px-4 py-3 align-top text-gray-500">
                  {display(field.envValue)}
                </td>
                <td className="px-4 py-3 align-top">
                  {field.type === "bool" ? (
                    <select
                      value={form[field.key] ?? ""}
                      disabled={!canUpdate}
                      onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className={inputClass}
                    >
                      <option value="">跟随 .env</option>
                      <option value="true">开启</option>
                      <option value="false">关闭</option>
                    </select>
                  ) : field.type === "select" ? (
                    <select
                      value={form[field.key] ?? ""}
                      disabled={!canUpdate}
                      onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className={inputClass}
                    >
                      <option value="">跟随 .env</option>
                      {field.options?.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === "number" ? "number" : "text"}
                      min={field.type === "number" ? 0 : undefined}
                      value={form[field.key] ?? ""}
                      disabled={!canUpdate}
                      onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      placeholder={`跟随 .env（${display(field.envValue)}）`}
                      className={inputClass}
                    />
                  )}
                </td>
              </tr>
            ))}
            {!fields.length && !loading && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-gray-500">
                  没有可管理的参数，检查数据库迁移是否已执行。
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primaryClass} disabled={!canUpdate || saving || !dirty.length} onClick={() => void submit()}>
          {saving ? "保存中…" : `保存改动${dirty.length ? `（${dirty.length}）` : ""}`}
        </button>
        <button
          type="button"
          className={btnClass}
          disabled={!canUpdate || saving || !Object.values(initial).some((value) => value !== "")}
          onClick={() => void revertAll()}
        >
          全部改回跟随 .env
        </button>
        {loading && <span className="text-sm text-gray-500">加载中…</span>}
        {!loading && updatedBy && (
          <span className="text-sm text-gray-500">
            上次由 {updatedBy} 于 {updatedAt} 修改
          </span>
        )}
      </div>

      <div className="rounded-2xl bg-white p-4 text-sm text-gray-600 shadow-sm ring-1 ring-gray-100">
        <div className="font-medium text-gray-900">改之前要知道的两件事</div>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>默认免费次数只影响「没有单独设过值」的设备。台账里已经给某台设过数字的，改这里不影响它。</li>
          <li>模型名只对保存之后新提交的任务生效，正在排队的任务仍按提交时的模型轮询。</li>
        </ul>
      </div>
    </div>
  );
}
