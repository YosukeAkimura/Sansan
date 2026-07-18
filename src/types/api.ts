// クライアント側で使うAPIレスポンスの型定義

export type CardStatus = "PROCESSING" | "NEEDS_REVIEW" | "CONFIRMED";
export type CardVisibility = "PRIVATE" | "TENANT";

export interface CardSummary {
  id: string;
  fullName: string | null;
  companyName: string | null;
  departmentName: string | null;
  title: string | null;
  email: string | null;
  status: CardStatus;
  visibility: CardVisibility;
  createdAt: string;
  owner: { id: string; name: string };
  images: Array<{ id: string }>;
}

export interface CardDetail {
  id: string;
  fullName: string | null;
  fullNameReading: string | null;
  companyName: string | null;
  departmentName: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  fax: string | null;
  postalCode: string | null;
  address: string | null;
  url: string | null;
  rawText: string | null;
  memo: string | null;
  exchangedAt: string | null;
  exchangedContext: string | null;
  fieldConfidence: Record<string, number> | null;
  status: CardStatus;
  visibility: CardVisibility;
  createdAt: string;
  updatedAt: string;
  owner: { id: string; name: string };
  images: Array<{ id: string; side: "FRONT" | "BACK"; mimeType: string }>;
  canEdit: boolean;
}

export interface CardListResponse {
  items: CardSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface OcrJobInfo {
  id: string;
  provider: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface DuplicatePairCard {
  id: string;
  fullName: string | null;
  companyName: string | null;
  departmentName: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  status: CardStatus;
  createdAt: string;
  owner: { id: string; name: string };
  images: Array<{ id: string }>;
}

export interface DuplicateCandidateItem {
  id: string;
  score: number;
  reason: Record<string, unknown> | null;
  status: "PENDING" | "MERGED" | "DISMISSED";
  createdAt: string;
  cardA: DuplicatePairCard;
  cardB: DuplicatePairCard;
}

export interface MeResponse {
  user: { id: string; name: string; email: string; role: "ADMIN" | "MEMBER" | "VIEWER" };
  tenant: { id: string; name: string; slug: string };
}
