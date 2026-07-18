import { describe, expect, it } from "vitest";
import { DUPLICATE_THRESHOLD, scoreCardPair } from "@/lib/duplicates/detector";

const base = {
  fullName: null,
  companyName: null,
  email: null,
  phone: null,
  mobile: null,
};

describe("scoreCardPair", () => {
  it("メール完全一致はスコア 1.0（大文字小文字は無視）", () => {
    const { score, reason } = scoreCardPair(
      { ...base, email: "Taro@Example.com" },
      { ...base, email: "taro@example.com" }
    );
    expect(score).toBe(1);
    expect(reason.email).toBe("exact");
  });

  it("同姓同名 + 同一会社はしきい値を超える", () => {
    const { score } = scoreCardPair(
      { ...base, fullName: "山田 太郎", companyName: "株式会社アクメ" },
      { ...base, fullName: "山田太郎", companyName: "アクメ株式会社" }
    );
    expect(score).toBeGreaterThanOrEqual(DUPLICATE_THRESHOLD);
  });

  it("同姓同名 + 電話一致もしきい値を超える", () => {
    const { score } = scoreCardPair(
      { ...base, fullName: "山田太郎", phone: "03-1234-5678" },
      { ...base, fullName: "山田太郎", mobile: null, phone: "0312345678" }
    );
    expect(score).toBeGreaterThanOrEqual(DUPLICATE_THRESHOLD);
  });

  it("別人（氏名も会社も異なる）はしきい値未満", () => {
    const { score } = scoreCardPair(
      { ...base, fullName: "山田太郎", companyName: "株式会社アクメ" },
      { ...base, fullName: "佐藤花子", companyName: "サンプル商事株式会社" }
    );
    expect(score).toBeLessThan(DUPLICATE_THRESHOLD);
  });

  it("同一会社なだけ（氏名が異なる）ではしきい値未満", () => {
    const { score } = scoreCardPair(
      { ...base, fullName: "山田太郎", companyName: "株式会社アクメ" },
      { ...base, fullName: "鈴木一郎", companyName: "株式会社アクメ" }
    );
    expect(score).toBeLessThan(DUPLICATE_THRESHOLD);
  });

  it("メールが異なれば完全一致扱いにはならない", () => {
    const { reason } = scoreCardPair(
      { ...base, fullName: "山田太郎", email: "a@example.com" },
      { ...base, fullName: "山田太郎", email: "b@example.com" }
    );
    expect(reason.email).toBeUndefined();
  });
});
