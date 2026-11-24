// Pembungkus fetch untuk route `/api/**` dari browser (client component).
// Membaca envelope `{ success, data }` / `{ success: false, error }`.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** Field tambahan di `error`, mis. `missingItems` saat publish ditolak. */
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === "string")
    headers.set("Content-Type", "application/json");

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const json = await res.json().catch(() => null);

  if (res.status === 401 && typeof window !== "undefined") {
    const here = window.location.pathname + window.location.search;
    // Sengaja reload penuh: dipanggil di luar komponen (tanpa useRouter) dan state lama dibuang.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?callbackUrl=${encodeURIComponent(here)}`);
  }

  if (!res.ok || !json?.success) {
    const {
      code = "UNKNOWN",
      message = `HTTP ${res.status}`,
      ...details
    } = json?.error ?? {};
    throw new ApiError(res.status, code, message, details);
  }
  return json.data as T;
}
