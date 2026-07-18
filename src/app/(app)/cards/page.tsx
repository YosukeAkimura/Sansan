"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client-api";
import { StatusBadge, VisibilityBadge } from "@/components/StatusBadge";
import type { CardListResponse, CardStatus } from "@/types/api";

export default function CardsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<CardStatus | "">("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CardListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (query: string, st: string, pg: number) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(pg) });
      if (query) params.set("q", query);
      if (st) params.set("status", st);
      const res = await apiFetch<CardListResponse>(`/api/cards?${params}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "読み込みに失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  // 検索語はデバウンスして再取得
  useEffect(() => {
    const timer = setTimeout(() => load(q, status, page), q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [q, status, page, load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">名刺一覧</h1>
        <Link
          href="/cards/upload"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          ＋ 名刺を追加
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="氏名・会社名・メール等で検索"
          className="w-72 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as CardStatus | "");
            setPage(1);
          }}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        >
          <option value="">すべてのステータス</option>
          <option value="PROCESSING">OCR処理中</option>
          <option value="NEEDS_REVIEW">要確認</option>
          <option value="CONFIRMED">確認済み</option>
        </select>
      </div>

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      {loading && !data && <p className="mt-6 text-sm text-slate-500">読み込み中...</p>}

      {data && data.items.length === 0 && (
        <div className="mt-10 rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-slate-500">名刺がまだありません</p>
          <Link href="/cards/upload" className="mt-2 inline-block text-sm font-medium text-blue-600 hover:underline">
            最初の名刺をアップロードする →
          </Link>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data?.items.map((card) => (
          <Link
            key={card.id}
            href={`/cards/${card.id}`}
            className="flex gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow"
          >
            <div className="h-16 w-24 flex-shrink-0 overflow-hidden rounded bg-slate-100">
              {card.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/images/${card.images[0].id}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  画像なし
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate font-semibold">{card.fullName ?? "（氏名未設定）"}</p>
                <StatusBadge status={card.status} />
              </div>
              <p className="mt-0.5 truncate text-sm text-slate-600">
                {card.companyName ?? "（会社名未設定）"}
              </p>
              <p className="truncate text-xs text-slate-400">
                {[card.departmentName, card.title].filter(Boolean).join(" / ") || "—"}
              </p>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                <VisibilityBadge visibility={card.visibility} />
                <span>所有: {card.owner.name}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {data && data.total > data.limit && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            前へ
          </button>
          <span className="text-slate-500">
            {page} / {totalPages} ページ（全{data.total}件）
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            次へ
          </button>
        </div>
      )}
    </div>
  );
}
