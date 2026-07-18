import { describe, expect, it } from "vitest";
import { diceSimilarity } from "@/lib/similarity";
import { normalizeCompanyName } from "@/lib/company-normalizer";

describe("diceSimilarity", () => {
  it("完全一致は 1.0", () => {
    expect(diceSimilarity("山田太郎", "山田太郎")).toBe(1);
  });

  it("空白・全半角ゆれを吸収する", () => {
    expect(diceSimilarity("山田 太郎", "山田太郎")).toBe(1);
    expect(diceSimilarity("ABC", "ａｂｃ")).toBe(1);
  });

  it("類似した名前は高スコア", () => {
    expect(diceSimilarity("山田太郎", "山田太朗")).toBeGreaterThan(0.6);
  });

  it("無関係な文字列は低スコア", () => {
    expect(diceSimilarity("山田太郎", "佐藤花子")).toBeLessThan(0.3);
  });

  it("null / 空文字は 0", () => {
    expect(diceSimilarity(null, "山田")).toBe(0);
    expect(diceSimilarity("", "")).toBe(0);
  });
});

describe("normalizeCompanyName", () => {
  it("法人格を除去する", () => {
    expect(normalizeCompanyName("株式会社アクメ")).toBe("アクメ");
    expect(normalizeCompanyName("アクメ株式会社")).toBe("アクメ");
    expect(normalizeCompanyName("（株）アクメ")).toBe("アクメ");
  });

  it("英語の法人格も除去する", () => {
    expect(normalizeCompanyName("Acme Inc.")).toBe("acme");
    expect(normalizeCompanyName("ACME Co., Ltd.")).toBe("acme");
  });

  it("空白・記号・大文字小文字を正規化する", () => {
    expect(normalizeCompanyName("アクメ・ホールディングス")).toBe(
      normalizeCompanyName("アクメホールディングス")
    );
  });

  it("表記ゆれした同一会社が同じキーになる", () => {
    expect(normalizeCompanyName("株式会社サンプル商事")).toBe(
      normalizeCompanyName("サンプル商事（株）")
    );
  });
});
