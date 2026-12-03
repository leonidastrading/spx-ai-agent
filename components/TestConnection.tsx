"use client";

import { useState } from "react";

type Result =
  | { configured: false; reason: string }
  | { configured: true; accountNumber: string; equity: number; status: string }
  | { configured: true; error: string }
  | { error: string };

/** Re-checks a part's paper account keys now, without reloading the page. */
export default function TestConnection({ part }: { part: "trader" | "swing" }) {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);

  async function test() {
    setBusy(true);
    setR(null);
    try {
      const res = await fetch(`/api/paper-account?part=${part}`, { method: "POST" });
      setR(await res.json());
    } catch (err) {
      setR({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  let out: React.ReactNode = null;
  if (r && "accountNumber" in r) {
    out = <span className="pos">Connected: paper account <b>{r.accountNumber}</b> · equity ${r.equity.toLocaleString("en-US", { maximumFractionDigits: 0 })} · {r.status}. Reload the page to clear the error.</span>;
  } else if (r) {
    const msg = "reason" in r ? r.reason : r.error;
    out = (
      <span className="call-error">
        Still failing: {msg}.{/\b401\b|unauthorized/i.test(msg) && " Alpaca rejected these keys. If you've just changed them in Vercel, redeploy first: a running deployment keeps the values it started with."}
      </span>
    );
  }

  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
      <button onClick={test} disabled={busy}>{busy ? "Testing…" : "Test connection"}</button>
      {out && <span className="small">{out}</span>}
    </span>
  );
}
