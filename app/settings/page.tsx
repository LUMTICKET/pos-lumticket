"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, clearTokens, getToken } from "@/lib/api";
import PosHeader from "@/components/PosHeader";

export default function SettingsPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  async function changePassword() {
    setError("");
    setNotice("");
    if (!currentPassword) return setError("Enter your current password.");
    if (newPassword.length < 8) return setError("New password must be at least 8 characters.");
    if (newPassword !== confirmPassword) return setError("The two passwords do not match.");
    setBusy(true);
    try {
      await api("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
      setNotice("Password changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    clearTokens();
    router.replace("/login");
  }

  return (
    <div>
    <PosHeader active="settings" />
    <main className="pos-main">
      <div className="card">
        <div className="card-title">Settings</div>
        <div className="muted small">Change the password you use to sign in to the POS console.</div>
      </div>

      <div className="card">
        <div className="card-title">Change password</div>
        <div className="grid-2">
          <label className="field">
            Current password
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </label>
          <label className="field">
            New password
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </label>
          <label className="field">
            Confirm new password
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </label>
        </div>
        {error ? <div className="banner error">{error}</div> : null}
        {notice ? <div className="banner ok">{notice}</div> : null}
        <div className="btn-row">
          <button className="btn navy" type="button" disabled={busy} onClick={changePassword}>
            {busy ? "Saving…" : "Change password"}
          </button>
          <button className="btn ghost" type="button" onClick={() => router.push("/pos")}>
            Back to POS
          </button>
        </div>
      </div>

      <div className="btn-row">
        <button className="btn" type="button" onClick={signOut}>
          Sign out
        </button>
      </div>
    </main>
    </div>
  );
}