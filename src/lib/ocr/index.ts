import type { OcrProvider } from "./types";
import { GoogleVisionOcrProvider } from "./providers/google-vision";
import { MockOcrProvider } from "./providers/mock";
import { TesseractOcrProvider } from "./providers/tesseract";

// OCR_PROVIDER 環境変数でプロバイダーを切り替える Factory。
// 追加時はここに1行足すだけで差し替え可能。

const providers: Record<string, () => OcrProvider> = {
  tesseract: () => new TesseractOcrProvider(),
  "google-vision": () => new GoogleVisionOcrProvider(),
  mock: () => new MockOcrProvider(),
};

let cached: OcrProvider | null = null;

export function getOcrProvider(): OcrProvider {
  if (cached) return cached;
  const name = process.env.OCR_PROVIDER ?? "tesseract";
  const factory = providers[name];
  if (!factory) {
    throw new Error(
      `不明な OCR_PROVIDER: "${name}"（利用可能: ${Object.keys(providers).join(", ")}）`
    );
  }
  cached = factory();
  return cached;
}
