import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError } from "@/lib/auth/guard";

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse {
  return NextResponse.json({ error: { code, message, details } }, { status });
}

/**
 * Route Handler 共通ラッパー。
 * ApiError / ZodError を統一フォーマット { error: { code, message, details } } に変換する。
 */
export function handleApi<Args extends unknown[]>(
  fn: (...args: Args) => Promise<NextResponse | Response>
): (...args: Args) => Promise<NextResponse | Response> {
  return async (...args: Args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof ApiError) {
        return jsonError(err.status, err.code, err.message);
      }
      if (err instanceof ZodError) {
        return jsonError(400, "validation_error", "入力内容に誤りがあります", err.flatten());
      }
      console.error("[api] unhandled error:", err);
      return jsonError(500, "internal_error", "サーバーエラーが発生しました");
    }
  };
}

export function parsePagination(searchParams: URLSearchParams): {
  page: number;
  limit: number;
  skip: number;
} {
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
