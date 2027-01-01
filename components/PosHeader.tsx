"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, clearTokens } from "@/lib/api";

export default function PosHeader({ active, onSell, onToday }: { active: "sell" | "today" | "settings"; onSell?: () => void; onToday?: () => void }) {
  const router = useRouter();
  const [counter, setCounter] = useState("");

  useEffect(() => {
    api<{ agent: { channelName: string; name: string } }>("/api/agent-pos/me")
      .then((d) => setCounter(d.agent.channelName || d.agent.name))
      .catch(() => {});
  }, []);

  async function lock() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    clearTokens();
    router.replace("/login");
  }

  return (
    <header className="pos-header">
      <div className="brand">
        <div className="logo">Lum<span>ticket</span></div>
        <strong>POS{counter ? ` · ${counter}` : ""}</strong>
      </div>
      <nav className="pos-nav">
        <button className={active === "sell" ? "active" : ""} onClick={onSell ?? (() => router.push("/pos"))}>Sell</button>
        <button className={active === "today" ? "active" : ""} onClick={onToday ?? (() => router.push("/pos?tab=today"))}>Today</button>
        <button className={active === "settings" ? "active" : ""} onClick={() => router.push("/settings")}>Settings</button>
        <button onClick={lock}>Lock</button>
      </nav>
    </header>
  );
}
