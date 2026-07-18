import type { OcrProvider, OcrRawResult } from "../types";

// Google Cloud Vision API（DOCUMENT_TEXT_DETECTION）プロバイダー。
// SDKを使わずREST APIを直接叩く（依存を増やさないため）。
// GOOGLE_VISION_API_KEY が必要。

interface VisionResponse {
  responses?: Array<{
    fullTextAnnotation?: { text?: string };
    textAnnotations?: Array<{ description?: string }>;
    error?: { message?: string };
  }>;
}

export class GoogleVisionOcrProvider implements OcrProvider {
  readonly name = "google-vision";

  async extractText(image: Buffer, _mimeType: string): Promise<OcrRawResult> {
    const apiKey = process.env.GOOGLE_VISION_API_KEY;
    if (!apiKey) {
      throw new Error("GOOGLE_VISION_API_KEY が設定されていません");
    }

    const res = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requests: [
            {
              image: { content: image.toString("base64") },
              features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
              imageContext: { languageHints: ["ja", "en"] },
            },
          ],
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Vision API エラー: HTTP ${res.status}`);
    }
    const json = (await res.json()) as VisionResponse;
    const first = json.responses?.[0];
    if (first?.error) {
      throw new Error(`Vision API エラー: ${first.error.message}`);
    }

    const fullText = first?.fullTextAnnotation?.text ?? "";
    return {
      fullText,
      blocks: fullText
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .map((text) => ({ text })),
    };
  }
}
