"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-api";
import type { CardDetail } from "@/types/api";

// 信頼度がこの値未満の項目は「要確認」としてハイライトする
const LOW_CONFIDENCE = 0.7;

const FIELDS: Array<{ key: string; label: string; type?: string }> = [
  { key: "fullName", label: "氏名" },
  { key: "fullNameReading", label: "ふりがな" },
  { key: "companyName", label: "会社名" },
  { key: "departmentName", label: "部署" },
  { key: "title", label: "役職" },
  { key: "email", label: "メールアドレス", type: "email" },
  { key: "phone", label: "電話番号" },
  { key: "mobile", label: "携帯番号" },
  { key: "fax", label: "FAX" },
  { key: "postalCode", label: "郵便番号" },
  { key: "address", label: "住所" },
  { key: "url", label: "URL" },
];

export default function CardEditPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [card, setCard] = useState<CardDetail | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [memo, setMemo] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "TENANT">("PRIVATE");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ card: CardDetail }>(`/api/cards/${id}`);
      setCard(res.card);
      const v: Record<string, string> = {};
      for (const f of FIELDS) {
        v[f.key] = (res.card[f.key as keyof CardDetail] as string | null) ?? "";
      }
      setValues(v);
      setMemo(res.card.memo ?? "");
      setVisibility(res.card.visibility);
    } catch (err) {
      setError(err instanceof Error ? err.message : "読み込みに失敗しました");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // OCR処理中は完了までポーリング
  useEffect(() => {
    if (card?.status !== "PROCESSING") return;
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [card?.status, load]);

  async function save(confirm: boolean) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/cards/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...values, memo, visibility, confirm }),
      });
      router.push(`/cards/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存に失敗しました");
      setBusy(false);
    }
  }

  if (error && !card) {
    return <p className="text-sm text-red-600">{error}</p>;
  }
  if (!card) return <p className="text-sm text-slate-500">読み込み中...</p>;

  if (!card.canEdit) {
    return (
      <div>
        <p className="text-sm text-red-600">この名刺を編集する権限がありません。</p>
        <Link href={`/cards/${id}`} className="mt-2 inline-block text-sm text-blue-600 hover:underline">
          ← 詳細へ戻る
        </Link>
      </div>
    );
  }

  const confidence = card.fieldConfidence ?? {};
  const lowFields = FIELDS.filter((f) => {
    const c = confidence[f.key];
    return values[f.key] !== "" && c !== undefined && c < LOW_CONFIDENCE;
  });

  return (
    <div>
      <div className="flex items-center gap-3">
        <Link href={`/cards/${id}`} className="text-sm text-slate-500 hover:underline">
          ← 詳細
        </Link>
        <h1 className="text-xl font-bold">OCR結果の確認・修正</h1>
      </div>

      {card.status === "PROCESSING" && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          OCR処理中です。完了すると自動でフォームに反映されます。
        </div>
      )}

      {lowFields.length > 0 && (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <span className="font-medium">読み取り信頼度が低い項目があります: </span>
          {lowFields.map((f) => f.label).join("、")}
          — 黄色の項目を確認してください。
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          {card.images[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/images/${card.images[0].id}`}
              alt="名刺画像"
              className="sticky top-20 w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-sm"
            />
          )}
          {card.rawText && (
            <details className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-600">
                OCR抽出テキスト（全文）
              </summary>
              <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-500">{card.rawText}</pre>
            </details>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(true);
          }}
          className="space-y-3"
        >
          {FIELDS.map((f) => {
            const conf = confidence[f.key];
            const isLow = values[f.key] !== "" && conf !== undefined && conf < LOW_CONFIDENCE;
            return (
              <div key={f.key}>
                <label className="flex items-center gap-2 text-sm font-medium">
                  {f.label}
                  {isLow && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-800">
                      要確認（信頼度 {Math.round((conf ?? 0) * 100)}%）
                    </span>
                  )}
                </label>
                <input
                  type={f.type ?? "text"}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className={`mt-1 w-full rounded-md border px-3 py-2 text-sm focus:outline-none ${
                    isLow
                      ? "border-amber-400 bg-amber-50 focus:border-amber-500"
                      : "border-slate-300 focus:border-blue-500"
                  }`}
                />
              </div>
            );
          })}

          <div>
            <label className="block text-sm font-medium">メモ</label>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium">公開範囲</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "PRIVATE" | "TENANT")}
              className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="PRIVATE">個人（自分と管理者のみ）</option>
              <option value="TENANT">組織全体に共有</option>
            </select>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              確認済みにして保存
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(false)}
              className="rounded-md border border-slate-300 px-5 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
            >
              下書き保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
