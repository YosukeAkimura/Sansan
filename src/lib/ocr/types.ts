// OCRプロバイダーの抽象化。
// 「テキスト抽出（プロバイダー依存）」と「名刺項目へのマッピング（プロバイダー非依存）」を分離する。

export interface OcrTextBlock {
  text: string;
  /** 0.0-1.0 */
  confidence?: number;
}

export interface OcrRawResult {
  fullText: string;
  blocks?: OcrTextBlock[];
  /** プロバイダーの生レスポンス（OcrJob.rawResult 用の要約に使う） */
  providerPayload?: unknown;
}

export interface OcrProvider {
  readonly name: string;
  extractText(image: Buffer, mimeType: string): Promise<OcrRawResult>;
}

export const CARD_FIELD_KEYS = [
  "fullName",
  "fullNameReading",
  "companyName",
  "departmentName",
  "title",
  "email",
  "phone",
  "mobile",
  "fax",
  "postalCode",
  "address",
  "url",
] as const;

export type CardFieldKey = (typeof CARD_FIELD_KEYS)[number];

export interface MappedCardFields {
  fields: Partial<Record<CardFieldKey, string>>;
  /** 項目別信頼度 0.0-1.0（UIの低信頼ハイライトに使用） */
  confidence: Partial<Record<CardFieldKey, number>>;
}
