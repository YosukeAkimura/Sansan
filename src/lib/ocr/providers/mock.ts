import type { OcrProvider, OcrRawResult } from "../types";

// ネットワーク・OCRエンジン不要のモックプロバイダー。
// ローカル開発（OCR_PROVIDER=mock）・自動テストで使用する。

const SAMPLE_TEXT = `株式会社サンプル商事
営業部 部長
山田 太郎
やまだ たろう
〒100-0001 東京都千代田区千代田1-1-1 サンプルビル5F
TEL: 03-1234-5678 FAX: 03-1234-5679
携帯: 090-1234-5678
taro.yamada@sample-shoji.co.jp
https://www.sample-shoji.co.jp`;

export class MockOcrProvider implements OcrProvider {
  readonly name = "mock";

  constructor(private readonly fixedText: string = SAMPLE_TEXT) {}

  async extractText(_image: Buffer, _mimeType: string): Promise<OcrRawResult> {
    return {
      fullText: this.fixedText,
      blocks: this.fixedText
        .split("\n")
        .map((text) => ({ text, confidence: 0.99 })),
    };
  }
}
