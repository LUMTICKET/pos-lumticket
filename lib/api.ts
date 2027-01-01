"use client";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "https://api.lumticket.com").replace(/\/$/, "");

const TOKEN_KEY = "lumticket_pos_token";
const REFRESH_KEY = "lumticket_pos_refresh";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setTokens(token: string | null, refreshToken?: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
  else if (refreshToken === null) window.localStorage.removeItem(REFRESH_KEY);
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

async function refreshToken(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const token = window.localStorage.getItem(REFRESH_KEY);
  if (!token) return false;
  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken: token }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data?.token) return false;
    setTokens(data.token, data.refreshToken ?? undefined);
    return true;
  } catch {
    return false;
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  retry?: boolean;
};

/** JSON request to the Lumticket API. Throws ApiError with the server's message. */
export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, retry = true } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, `Cannot reach the Lumticket server at ${API_URL}. Check your internet connection.`);
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (res.status === 401 && auth && retry) {
    if (await refreshToken()) return api<T>(path, { method, body, auth, retry: false });
  }

  if (!res.ok) {
    const message = (typeof data?.error === "string" && data.error) || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, typeof data?.code === "string" ? data.code : undefined);
  }
  return (data ?? {}) as T;
}

/** Downloads a protected file (ticket image) with the session token. */
export async function apiBlob(path: string): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === "string") message = data.error;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res.blob();
}

/** Malawian mobile money number in the local format (0999123456 / 0888123456), or null. */
export function normalizeMsisdn(phone: unknown): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (/^2650?[89]\d{8}$/.test(digits)) return `0${digits.slice(-9)}`;
  if (/^0[89]\d{8}$/.test(digits)) return digits;
  if (/^[89]\d{8}$/.test(digits)) return `0${digits}`;
  return null;
}

/** Mobile money network for a Malawian number: Airtel (098/099) or TNM (088/089). */
export function networkForMsisdn(msisdn: string | null): "tnm" | "airtel" {
  return msisdn && /^0(98|99)/.test(msisdn) ? "airtel" : "tnm";
}

export const money = (amount: number, currency = "MWK") =>
  `${currency} ${Math.round(amount).toLocaleString("en-US")}`;

export const formatWhen = (value: string | Date | null | undefined) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
};
