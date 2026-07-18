// クライアントコンポーネント用の fetch ラッパー。
// APIの統一エラーフォーマット { error: { code, message } } を Error に変換する。

export class ClientApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isForm = init?.body instanceof FormData;
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const json = (await res.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null;
  if (!res.ok) {
    throw new ClientApiError(
      res.status,
      json?.error?.code ?? "unknown",
      json?.error?.message ?? `エラーが発生しました（HTTP ${res.status}）`
    );
  }
  return json as T;
}
