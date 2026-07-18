"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client-api";
import type { CardVisibility } from "@/types/api";

interface UploadedCard {
  id: string;
  fileName: string;
  ocrStatus: "PROCESSING" | "NEEDS_REVIEW" | "CONFIRMED" | "FAILED";
}

export default function UploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [visibility, setVisibility] = useState<CardVisibility>("PRIVATE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<UploadedCard[]>([]);

  function onSelect(list: FileList | null) {
    if (!list) return;
    setFiles((prev) => [...prev, ...Array.from(list)].slice(0, 20));
    setError(null);
  }

  async function pollOcr(cardId: string) {
    // OCR完了までポーリング（最大約2分）
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await apiFetch<{ cardStatus: UploadedCard["ocrStatus"]; jobs: Array<{ status: string }> }>(
          `/api/cards/${cardId}/ocr`
        );
        if (res.cardStatus !== "PROCESSING") {
          setUploaded((prev) =>
            prev.map((u) => (u.id === cardId ? { ...u, ocrStatus: res.cardStatus } : u))
          );
          return;
        }
      } catch {
        // 一時的なエラーはリトライ
      }
    }
    setUploaded((prev) =>
      prev.map((u) => (u.id === cardId ? { ...u, ocrStatus: "FAILED" } : u))
    );
  }

  async function onUpload() {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      for (const f of files) form.append("files", f);
      form.append("visibility", visibility);
      const res = await apiFetch<{ cards: Array<{ id: string; fileName: string }> }>(
        "/api/cards/upload",
        { method: "POST", body: form }
      );
      const items: UploadedCard[] = res.cards.map((c) => ({
        id: c.id,
        fileName: c.fileName,
        ocrStatus: "PROCESSING",
      }));
      setUploaded(items);
      setFiles([]);
      for (const item of items) void pollOcr(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "アップロードに失敗しました");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-xl font-bold">名刺のアップロード</h1>
      <p className="mt-1 text-sm text-slate-500">
        複数枚まとめてアップロードできます。スマートフォンではカメラで直接撮影できます。
      </p>

      <div
        className="mt-6 cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white p-10 text-center hover:border-blue-400"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onSelect(e.dataTransfer.files);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          capture="environment"
          multiple
          className="hidden"
          onChange={(e) => onSelect(e.target.files)}
        />
        <p className="font-medium text-slate-700">クリックして選択 / ドラッグ＆ドロップ</p>
        <p className="mt-1 text-xs text-slate-400">JPEG / PNG / WebP / HEIC、1枚10MBまで、最大20枚</p>
      </div>

      {files.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-sm font-medium">選択中: {files.length}枚</p>
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={URL.createObjectURL(f)}
                  alt={f.name}
                  className="h-16 w-full rounded object-cover"
                />
                <button
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-xs text-white"
                  aria-label="削除"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              公開範囲:
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as CardVisibility)}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              >
                <option value="PRIVATE">個人（自分と管理者のみ）</option>
                <option value="TENANT">組織全体に共有</option>
              </select>
            </label>
            <button
              onClick={onUpload}
              disabled={busy}
              className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? "アップロード中..." : `${files.length}枚をアップロード`}
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      {uploaded.length > 0 && (
        <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">OCR処理状況</h2>
          <ul className="mt-3 space-y-2">
            {uploaded.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-slate-600">{u.fileName}</span>
                {u.ocrStatus === "PROCESSING" ? (
                  <span className="flex items-center gap-2 text-blue-600">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                    OCR処理中...
                  </span>
                ) : u.ocrStatus === "FAILED" ? (
                  <span className="text-red-600">タイムアウト（詳細画面で再実行できます）</span>
                ) : (
                  <Link
                    href={`/cards/${u.id}/edit`}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    結果を確認する →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
