import { describe, expect, it } from "vitest";
import { mapOcrResult } from "@/lib/ocr/mapper";

const SAMPLE = `株式会社サンプル商事
営業部 部長
山田 太郎
やまだ たろう
〒100-0001 東京都千代田区千代田1-1-1 サンプルビル5F
TEL: 03-1234-5678 FAX: 03-1234-5679
携帯: 090-1234-5678
taro.yamada@sample-shoji.co.jp
https://www.sample-shoji.co.jp`;

describe("mapOcrResult", () => {
  const result = mapOcrResult({ fullText: SAMPLE });

  it("メールアドレスを抽出する", () => {
    expect(result.fields.email).toBe("taro.yamada@sample-shoji.co.jp");
    expect(result.confidence.email).toBeGreaterThanOrEqual(0.9);
  });

  it("URLを抽出する", () => {
    expect(result.fields.url).toBe("https://www.sample-shoji.co.jp");
  });

  it("電話・FAX・携帯をラベルで判別する", () => {
    expect(result.fields.phone).toBe("03-1234-5678");
    expect(result.fields.fax).toBe("03-1234-5679");
    expect(result.fields.mobile).toBe("090-1234-5678");
  });

  it("郵便番号と住所を抽出する", () => {
    expect(result.fields.postalCode).toBe("100-0001");
    expect(result.fields.address).toContain("東京都千代田区");
  });

  it("会社名（法人格を含む行）を抽出する", () => {
    expect(result.fields.companyName).toBe("株式会社サンプル商事");
  });

  it("部署と役職を分離して抽出する", () => {
    expect(result.fields.departmentName).toBe("営業部");
    expect(result.fields.title).toBe("部長");
  });

  it("氏名（漢字+空白+漢字）とふりがなを抽出する", () => {
    expect(result.fields.fullName).toBe("山田 太郎");
    expect(result.fields.fullNameReading).toBe("やまだ たろう");
  });

  it("氏名の信頼度はパターン項目より低い", () => {
    expect(result.confidence.fullName).toBeLessThan(result.confidence.email!);
  });

  it("空テキストでは何も抽出しない", () => {
    const empty = mapOcrResult({ fullText: "" });
    expect(Object.keys(empty.fields)).toHaveLength(0);
  });

  it("全角の電話番号・郵便番号も正規化して抽出する", () => {
    const r = mapOcrResult({
      fullText: "〒１５０-０００２\nＴＥＬ：０３-９８７６-５４３２",
    });
    expect(r.fields.postalCode).toBe("150-0002");
    expect(r.fields.phone).toBe("03-9876-5432");
  });
});
