"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, clearTokens, setTokens } from "@/lib/api";

type LoginResponse = {
  token?: string;
  refreshToken?: string;
  requires2FA?: boolean;
  challengeToken?: string;
  error?: string;
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function finishSignIn(res: LoginResponse) {
    if (!res.token) throw new ApiError(401, "Sign in failed. Try again.");
    setTokens(res.token, res.refreshToken ?? null);
    // Only active agents may use this app.
    try {
      await api("/api/agent-pos/me");
    } catch (err) {
      clearTokens();
      throw err;
    }
    router.replace("/pos");
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Enter your agent email and password.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<LoginResponse>("/api/auth/login", {
        method: "POST",
        auth: false,
        body: { identifier: email.trim(), password },
      });
      if (res.requires2FA) {
        setChallenge(res.challengeToken ?? null);
        setCode("");
        return;
      }
      await finishSignIn(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!challenge) return;
    setBusy(true);
    try {
      const res = await api<LoginResponse>("/api/auth/2fa", {
        method: "POST",
        auth: false,
        body: { challengeToken: challenge, code: code.trim() },
      });
      await finishSignIn(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The code is not correct.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={challenge ? submitCode : submitCredentials}>
        <div style={{ fontSize: 22, fontWeight: 700, color: "var(--navy)" }}>
          Lum<span style={{ color: "var(--gold)" }}>ticket</span> <span style={{ color: "var(--muted)", fontSize: 14, fontWeight: 600 }}>Agent POS</span>
        </div>
        <h1>{challenge ? "Enter your email code" : "Agent sign in"}</h1>
        <div className="muted">
          {challenge
            ? "We sent a 6-digit code to your agent email. Enter it to finish signing in."
            : "Sign in with the agent email and the password Lumticket sent to you. Sell and print tickets for your customers at the counter."}
        </div>

        {!challenge ? (
          <>
            <label className="field">
              Agent email
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="agent@example.com"
                autoFocus
              />
            </label>
            <label className="field">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password from your email"
              />
            </label>
          </>
        ) : (
          <label className="field">
            6-digit code
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              autoFocus
            />
          </label>
        )}

        {error ? <div className="banner error">{error}</div> : null}

        <button className="btn gold" type="submit" disabled={busy}>
          {busy ? "Please wait…" : challenge ? "Verify code" : "Sign in"}
        </button>
        {challenge ? (
          <button
            className="btn ghost"
            type="button"
            onClick={() => {
              setChallenge(null);
              setError("");
            }}
          >
            Back
          </button>
        ) : null}
        <div className="muted small">
          Only Lumticket agents can use this app. If you forgot your password, ask the Lumticket administrator to create it again.
        </div>
      </form>
    </div>
  );
}
