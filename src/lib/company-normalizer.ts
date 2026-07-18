// 会社名の正規化（名寄せキーの生成）。
// 法人格・空白・記号ゆれを吸収し、全半角を統一して小文字化する。

const LEGAL_FORM_PATTERNS: RegExp[] = [
  /株式会社/g,
  /有限会社/g,
  /合同会社/g,
  /合資会社/g,
  /合名会社/g,
  /一般社団法人/g,
  /公益社団法人/g,
  /一般財団法人/g,
  /公益財団法人/g,
  /特定非営利活動法人/g,
  /\(株\)/g,
  /\(有\)/g,
  /\(同\)/g,
  /co\.?,?\s*ltd\.?/gi,
  /company\s+limited/gi,
  /\binc\.?/gi,
  /\bcorp(?:oration)?\.?/gi,
  /\bk\.?k\.?\b/gi,
  /\bllc\b/gi,
  /\bltd\.?/gi,
  /\bg\.?k\.?\b/gi,
];

export function normalizeCompanyName(name: string | null | undefined): string {
  if (!name) return "";
  // NFKC で全角英数・(株) などの合成文字を半角へ統一
  let s = name.normalize("NFKC");
  for (const pattern of LEGAL_FORM_PATTERNS) {
    s = s.replace(pattern, "");
  }
  return s
    .replace(/[\s　]+/g, "")
    .replace(/[・･.,、。]/g, "")
    .toLowerCase();
}
