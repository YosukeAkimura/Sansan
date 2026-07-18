"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client-api";
import { StatusBadge } from "@/components/StatusBadge";
import type { DuplicateCandidateItem, DuplicatePairCard } from "@/types/api";

function CardPanel({
  card,
  highlight,
  onKeep,
  busy,
}: {
  card: DuplicatePairCard;
  highlight: boolean;
  onKeep: () => void;
  busy: boolean;
}) {
  return (
    <div
      className={`flex-1 rounded-lg border p-4 ${
        highlight ? "border-blue-300 bg-blue-50/50" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/cards/${card.id}`} className="font-semibold text-blue-700 hover:underline">
          {card.fullName ?? "（氏名未設定）"}
        </Link>
        <StatusBadge status={card.status} />
      </div>
      <dl className="mt-2 space-y-1 text-sm text-slate-600">
        <div>会社: {card.companyName ?? "—"}</div>
        <div>部署/役職: {[card.departmentName, card.title].filter(Boolean).join(" / ") || "—"}</div>
        <div>メール: {card.email ?? "—"}</div>
        <div>電話: {card.phone ?? card.mobile ?? "—"}</div>
        <div className="text-xs text-slate-400">
          所有: {card.owner.name} / 登録: {new Date(card.createdAt).toLocaleDateString("ja-JP")}
        </div>
      </dl>
      {card.images[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/images/${card.images[0].id}`}
          alt=""
          className="mt-2 h-24 rounded border border-slate-200 object-cover"
        />
      )}
      <button
        onClick={onKeep}
        disabled={busy}
        className="mt-3 w-full rounded-md border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40"
      >
        こちらを残してマージ
      </button>
    </div>
  );
}

export default function DuplicatesPage() {
  const [items, setItems] = useState<DuplicateCandidateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: DuplicateCandidateItem[] }>(
        "/api/duplicates?status=PENDING&limit=50"
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "読み込みに失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function merge(item: DuplicateCandidateItem, keep: "A" | "B") {
    const target = keep === "A" ? item.cardA : item.cardB;
    const source = keep === "A" ? item.cardB : item.cardA;
    if (
      !confirm(
        `「${source.fullName ?? "（氏名未設定）"}」を「${target.fullName ?? "（氏名未設定）"}」に統合します。統合元は削除されます（画像・履歴は引き継がれます）。よろしいですか？`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      await apiFetch("/api/cards/merge", {
        method: "POST",
        body: JSON.stringify({ sourceCardId: source.id, targetCardId: target.id }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "マージに失敗しました");
    } finally {
      setBusyId(null);
    }
  }

  async function dismiss(item: DuplicateCandidateItem) {
    setBusyId(item.id);
    setError(null);
    try {
      await apiFetch(`/api/duplicates/${item.id}/dismiss`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作に失敗しました");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h1 className="text-xl font-bold">重複候補</h1>
      <p className="mt-1 text-sm text-slate-500">
        氏名・会社名・メールアドレスの類似から重複の可能性がある名刺を検出しています。
      </p>

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      {loading && <p className="mt-6 text-sm text-slate-500">読み込み中...</p>}

      {!loading && items.length === 0 && (
        <div className="mt-10 rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
          未処理の重複候補はありません 🎉
        </div>
      )}

      <div className="mt-4 space-y-4">
        {items.map((item) => (
          <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-600">
                類似度:{" "}
                <span className={item.score >= 0.9 ? "text-red-600" : "text-amber-600"}>
                  {Math.round(item.score * 100)}%
                </span>
                {item.reason && "email" in item.reason && item.reason.email === "exact" && (
                  <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">
                    メール完全一致
                  </span>
                )}
              </span>
              <button
                onClick={() => dismiss(item)}
                disabled={busyId === item.id}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                重複ではない
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <CardPanel
                card={item.cardA}
                highlight={false}
                busy={busyId === item.id}
                onKeep={() => merge(item, "A")}
              />
              <div className="flex items-center justify-center text-slate-300">⇄</div>
              <CardPanel
                card={item.cardB}
                highlight={false}
                busy={busyId === item.id}
                onKeep={() => merge(item, "B")}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
