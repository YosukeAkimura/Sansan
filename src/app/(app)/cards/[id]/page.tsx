"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-api";
import { StatusBadge, VisibilityBadge } from "@/components/StatusBadge";
import type { CardDetail } from "@/types/api";

const FIELD_LABELS: Array<[keyof CardDetail, string]> = [
  ["fullName", "氏名"],
  ["fullNameReading", "ふりがな"],
  ["companyName", "会社名"],
  ["departmentName", "部署"],
  ["title", "役職"],
  ["email", "メール"],
  ["phone", "電話"],
  ["mobile", "携帯"],
  ["fax", "FAX"],
  ["postalCode", "郵便番号"],
  ["address", "住所"],
  ["url", "URL"],
  ["memo", "メモ"],
];

export default function CardDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [card, setCard] = useState<CardDetail | null>(null);
  const [pendingDuplicates, setPendingDuplicates] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ card: CardDetail; pendingDuplicates: number }>(
        `/api/cards/${id}`
      );
      setCard(res.card);
      setPendingDuplicates(res.pendingDuplicates);
    } catch (err) {
      setError(err instanceof Error ? err.message : "読み込みに失敗しました");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // OCR処理中は自動更新
  useEffect(() => {
    if (card?.status !== "PROCESSING") return;
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [card?.status, load]);

  async function onDelete() {
    if (!confirm("この名刺を削除しますか？")) return;
    setBusy(true);
    try {
      await apiFetch(`/api/cards/${id}`, { method: "DELETE" });
      router.push("/cards");
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
      setBusy(false);
    }
  }

  async function onRetryOcr() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/cards/${id}/ocr/retry`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR再実行に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  if (error && !card) {
    return (
      <div>
        <p className="text-sm text-red-600">{error}</p>
        <Link href="/cards" className="mt-2 inline-block text-sm text-blue-600 hover:underline">
          ← 名刺一覧へ戻る
        </Link>
      </div>
    );
  }
  if (!card) return <p className="text-sm text-slate-500">読み込み中...</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/cards" className="text-sm text-slate-500 hover:underline">
            ← 一覧
          </Link>
          <h1 className="text-xl font-bold">{card.fullName ?? "（氏名未設定）"}</h1>
          <StatusBadge status={card.status} />
          <VisibilityBadge visibility={card.visibility} />
        </div>
        {card.canEdit && (
          <div className="flex gap-2">
            <button
              onClick={onRetryOcr}
              disabled={busy || card.status === "PROCESSING"}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
            >
              OCR再実行
            </button>
            <Link
              href={`/cards/${card.id}/edit`}
              className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              編集
            </Link>
            <button
              onClick={onDelete}
              disabled={busy}
              className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40"
            >
              削除
            </button>
          </div>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {pendingDuplicates > 0 && (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          この名刺には未処理の重複候補が {pendingDuplicates} 件あります。{" "}
          <Link href="/duplicates" className="font-medium underline">
            重複候補を確認する
          </Link>
        </div>
      )}

      {card.status === "PROCESSING" && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          OCR処理中です。完了すると自動で表示が更新されます。
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-500">名刺画像</h2>
          <div className="mt-2 space-y-3">
            {card.images.length === 0 && (
              <p className="text-sm text-slate-400">画像がありません</p>
            )}
            {card.images.map((img) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={img.id}
                src={`/api/images/${img.id}`}
                alt="名刺画像"
                className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-sm"
              />
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-slate-500">抽出情報</h2>
          <dl className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {FIELD_LABELS.map(([key, label]) => {
              const value = card[key] as string | null;
              return (
                <div key={key} className="flex px-4 py-2.5 text-sm">
                  <dt className="w-24 flex-shrink-0 text-slate-500">{label}</dt>
                  <dd className="min-w-0 break-words">
                    {key === "url" && value ? (
                      <a
                        href={value.startsWith("http") ? value : `https://${value}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        {value}
                      </a>
                    ) : (
                      value ?? <span className="text-slate-300">—</span>
                    )}
                  </dd>
                </div>
              );
            })}
            <div className="flex px-4 py-2.5 text-sm">
              <dt className="w-24 flex-shrink-0 text-slate-500">所有者</dt>
              <dd>{card.owner.name}</dd>
            </div>
            <div className="flex px-4 py-2.5 text-sm">
              <dt className="w-24 flex-shrink-0 text-slate-500">登録日</dt>
              <dd>{new Date(card.createdAt).toLocaleString("ja-JP")}</dd>
            </div>
          </dl>

          {card.rawText && (
            <details className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-600">
                OCR抽出テキスト（全文）
              </summary>
              <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-500">{card.rawText}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
