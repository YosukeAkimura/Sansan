import type { CardFieldKey, MappedCardFields, OcrRawResult } from "./types";

// OCR全文テキスト → 名刺項目へのヒューリスティックなマッピング。
// パターンで確実に取れる項目（メール・電話・郵便番号・URL）は高信頼、
// 行の見た目から推測する項目（氏名・会社名・役職）は低めの信頼度を付ける。

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const URL_RE = /(?:https?:\/\/[^\s]+|www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+[^\s]*)/i;
const POSTAL_RE = /〒?\s*(\d{3})\s*[-ー−‐]?\s*(\d{4})/;
const PHONE_RE = /0\d{1,4}[-‐ー−(（\s]?\d{1,4}[-‐ー−)）\s]?\d{3,4}/;

const COMPANY_RE =
  /(株式会社|有限会社|合同会社|合資会社|合名会社|一般社団法人|一般財団法人|\(株\)|（株）|\(有\)|（有）|Co\.,?\s*Ltd|Inc\.?|Corp\.?|K\.K\.|LLC|G\.K\.)/i;

const TITLE_KEYWORDS = [
  "代表取締役",
  "取締役",
  "執行役員",
  "社長",
  "副社長",
  "専務",
  "常務",
  "本部長",
  "部長",
  "次長",
  "課長",
  "係長",
  "主任",
  "所長",
  "支店長",
  "工場長",
  "マネージャー",
  "マネジャー",
  "リーダー",
  "ディレクター",
  "プロデューサー",
  "エンジニア",
  "デザイナー",
  "コンサルタント",
  "CEO",
  "COO",
  "CTO",
  "CFO",
  "CIO",
  "VP",
  "President",
  "Director",
  "Manager",
];

const DEPARTMENT_RE =
  /(事業部|営業部|開発部|技術部|総務部|人事部|経理部|企画部|管理部|.{1,10}部|.{1,10}課|.{1,10}室|.{1,12}グループ|.{1,12}チーム|.{1,10}本部|.{1,10}支店|.{1,10}営業所)$/;

const ADDRESS_HINT_RE =
  /(都|道|府|県|市|区|町|村|丁目|番地|ビル|タワー|階|号室|[0-9０-９]+[-ー−][0-9０-９]+)/;

// 名前らしい行: 漢字2〜5文字 + 空白 + 漢字1〜5文字（例: 山田 太郎）
const KANJI_NAME_RE = /^[一-龯々]{1,5}[\s　]+[一-龯々]{1,5}$/;
// 空白なし・短い漢字/かな行（フォールバック）
const LOOSE_NAME_RE = /^[一-龯々ぁ-んァ-ヶー]{2,8}$/;
const KANA_READING_RE = /^[ぁ-んァ-ヶー・\s　]{3,20}$/;

interface WorkingLine {
  text: string;
  consumed: boolean;
}

function setField(
  out: MappedCardFields,
  key: CardFieldKey,
  value: string,
  confidence: number
): void {
  if (out.fields[key] !== undefined) return; // 先勝ち
  out.fields[key] = value.trim();
  out.confidence[key] = confidence;
}

function normalizePhone(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[（(]/g, "-")
    .replace(/[）)]/g, "-")
    .replace(/[ー−‐]/g, "-")
    .replace(/\s+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function mapOcrResult(raw: OcrRawResult): MappedCardFields {
  const out: MappedCardFields = { fields: {}, confidence: {} };
  const lines: WorkingLine[] = raw.fullText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((text) => ({ text, consumed: false }));

  // --- パターンで確実に取れる項目 ---
  for (const line of lines) {
    const email = line.text.match(EMAIL_RE);
    if (email && out.fields.email === undefined) {
      setField(out, "email", email[0].toLowerCase(), 0.95);
      line.consumed = true;
      continue;
    }

    const url = line.text.match(URL_RE);
    if (url && !line.text.includes("@") && out.fields.url === undefined) {
      setField(out, "url", url[0].replace(/[、。,]$/, ""), 0.9);
      line.consumed = true;
      continue;
    }
  }

  // 電話系: 番号ごとに直前のラベル（TEL/FAX/携帯）を見て割り当てる
  // （「TEL: 03-xxxx FAX: 03-yyyy」のような併記行に対応）
  const phoneGlobalRe = new RegExp(PHONE_RE.source, "g");
  for (const line of lines) {
    const normalized = line.text.normalize("NFKC");
    let lastEnd = 0;
    let matchedAny = false;
    phoneGlobalRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = phoneGlobalRe.exec(normalized))) {
      const value = normalizePhone(m[0]);
      const label = normalized.slice(lastEnd, m.index);
      lastEnd = m.index + m[0].length;
      // 日本の電話番号は10〜11桁。郵便番号（7桁）等の誤マッチを除外する
      const digits = value.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 11) continue;
      matchedAny = true;
      const isMobile = /^0[789]0/.test(digits);

      if (/fax/i.test(label)) {
        setField(out, "fax", value, 0.9);
      } else if (/(携帯|mobile|cell)/i.test(label) || isMobile) {
        setField(out, "mobile", value, 0.9);
      } else if (/(tel|電話|℡)/i.test(label)) {
        setField(out, "phone", value, 0.9);
      } else {
        setField(out, "phone", value, 0.7);
      }
    }
    if (matchedAny && !ADDRESS_HINT_RE.test(normalized.replace(phoneGlobalRe, ""))) {
      line.consumed = true;
    }
  }

  // 郵便番号 + 住所
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const normalized = line.text.normalize("NFKC");
    const postal = normalized.match(POSTAL_RE);
    if (postal && out.fields.postalCode === undefined) {
      setField(out, "postalCode", `${postal[1]}-${postal[2]}`, 0.9);
      let address = normalized.replace(POSTAL_RE, "").replace(/^[\s、,]+/, "").trim();
      // 住所が次行に続くケース
      const next = lines[i + 1];
      if (next && !next.consumed && ADDRESS_HINT_RE.test(next.text) && !POSTAL_RE.test(next.text)) {
        address = `${address}${address ? " " : ""}${next.text}`.trim();
        next.consumed = true;
      }
      if (address) setField(out, "address", address, 0.8);
      line.consumed = true;
    }
  }
  // 郵便番号なしの住所行
  if (out.fields.address === undefined) {
    for (const line of lines) {
      if (line.consumed) continue;
      if (ADDRESS_HINT_RE.test(line.text) && line.text.length >= 8) {
        setField(out, "address", line.text, 0.55);
        line.consumed = true;
        break;
      }
    }
  }

  // --- 行の見た目から推測する項目 ---
  for (const line of lines) {
    if (line.consumed) continue;
    if (COMPANY_RE.test(line.text) && out.fields.companyName === undefined) {
      setField(out, "companyName", line.text, 0.85);
      line.consumed = true;
    }
  }

  for (const line of lines) {
    if (line.consumed) continue;
    const hit = TITLE_KEYWORDS.find((kw) => line.text.includes(kw));
    if (!hit) continue;
    // 「部長」等を含む行でも「〜部」だけの行は部署の可能性がある
    if (out.fields.title === undefined) {
      // 役職語の前に部署が併記されるケース（例: 営業部 部長）
      const idx = line.text.indexOf(hit);
      const before = line.text.slice(0, idx).trim();
      if (before && DEPARTMENT_RE.test(before) && out.fields.departmentName === undefined) {
        setField(out, "departmentName", before, 0.7);
        setField(out, "title", line.text.slice(idx).trim(), 0.75);
      } else {
        setField(out, "title", line.text, 0.75);
      }
      line.consumed = true;
    }
  }

  for (const line of lines) {
    if (line.consumed) continue;
    if (DEPARTMENT_RE.test(line.text) && out.fields.departmentName === undefined) {
      setField(out, "departmentName", line.text, 0.65);
      line.consumed = true;
    }
  }

  // 氏名: 未消費行から「漢字 + 空白 + 漢字」を最優先で探す
  let nameLineIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.consumed) continue;
    if (KANJI_NAME_RE.test(line.text)) {
      setField(out, "fullName", line.text.replace(/[\s　]+/g, " "), 0.75);
      line.consumed = true;
      nameLineIndex = i;
      break;
    }
  }
  if (out.fields.fullName === undefined) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.consumed) continue;
      if (LOOSE_NAME_RE.test(line.text.replace(/[\s　]/g, ""))) {
        setField(out, "fullName", line.text, 0.5);
        line.consumed = true;
        nameLineIndex = i;
        break;
      }
    }
  }

  // ふりがな: 氏名行の前後にあるかな行
  if (nameLineIndex >= 0) {
    for (const idx of [nameLineIndex - 1, nameLineIndex + 1]) {
      const line = lines[idx];
      if (!line || line.consumed) continue;
      if (KANA_READING_RE.test(line.text)) {
        setField(out, "fullNameReading", line.text.replace(/[\s　]+/g, " "), 0.6);
        line.consumed = true;
        break;
      }
    }
  }

  return out;
}
