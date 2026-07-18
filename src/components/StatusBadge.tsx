import type { CardStatus, CardVisibility } from "@/types/api";

const STATUS_STYLES: Record<CardStatus, { label: string; className: string }> = {
  PROCESSING: { label: "OCR処理中", className: "bg-blue-100 text-blue-700" },
  NEEDS_REVIEW: { label: "要確認", className: "bg-amber-100 text-amber-800" },
  CONFIRMED: { label: "確認済み", className: "bg-emerald-100 text-emerald-700" },
};

export function StatusBadge({ status }: { status: CardStatus }) {
  const s = STATUS_STYLES[status];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>
      {s.label}
    </span>
  );
}

export function VisibilityBadge({ visibility }: { visibility: CardVisibility }) {
  return visibility === "TENANT" ? (
    <span className="inline-block rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700">
      組織共有
    </span>
  ) : (
    <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      個人
    </span>
  );
}
