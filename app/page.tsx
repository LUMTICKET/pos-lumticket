"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getToken } from "@/lib/api";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace(getToken() ? "/pos" : "/login");
  }, [router]);
  return (
    <div className="login-wrap">
      <div className="muted">Opening the Agent POS…</div>
    </div>
  );
}
