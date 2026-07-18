import type { OcrProvider, OcrRawResult } from "../types";

// Tesseract.js プロバイダー（ローカル完結・APIキー不要）。
// 初回実行時に日本語の学習データ（jpn.traineddata 等）をCDNからダウンロードするため、
// オフライン環境では OCR_PROVIDER=mock を使うこと。

type TesseractWorker = {
  recognize(image: Buffer): Promise<{
    data: {
      text: string;
      confidence: number;
      lines?: Array<{ text: string; confidence: number }>;
    };
  }>;
};

let workerPromise: Promise<TesseractWorker> | null = null;

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      // 日本語 + 英語（メールアドレス・URL用）
      return (await createWorker(["jpn", "eng"])) as unknown as TesseractWorker;
    })();
  }
  return workerPromise;
}

export class TesseractOcrProvider implements OcrProvider {
  readonly name = "tesseract";

  async extractText(image: Buffer, _mimeType: string): Promise<OcrRawResult> {
    const worker = await getWorker();
    const { data } = await worker.recognize(image);
    return {
      fullText: data.text,
      blocks: (data.lines ?? []).map((line) => ({
        text: line.text.trim(),
        confidence: line.confidence / 100,
      })),
      providerPayload: { overallConfidence: data.confidence },
    };
  }
}
