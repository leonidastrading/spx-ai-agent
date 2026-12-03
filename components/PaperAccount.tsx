import { paperAccountSummary, type BrokerPart } from "@/lib/paper-broker";
import TestConnection from "./TestConnection";

/** Which Alpaca paper account this part trades, so it can be checked against the Alpaca dashboard. */
export default async function PaperAccount({ part }: { part: BrokerPart }) {
  const a = await paperAccountSummary(part);
  const label = part === "trader" ? "Day trader" : "Swing sleeve";
  if (!a.configured) {
    return (
      <p className="small call-error" style={{ margin: "6px 0 0" }}>
        {label} paper account: not set up. {a.reason}. Create a separate Alpaca paper account (not the one your news monitor trades), put its keys in Vercel as{" "}
        <code>{part === "trader" ? "TRADER" : "SWING"}_ALPACA_KEY_ID</code> / <code>{part === "trader" ? "TRADER" : "SWING"}_ALPACA_SECRET_KEY</code>, and redeploy.
        <br />
        <TestConnection part={part} />
      </p>
    );
  }
  if ("error" in a) {
    const rejected = /\b401\b|unauthorized/i.test(a.error);
    return (
      <div className="small" style={{ margin: "6px 0 0" }}>
        <p className="call-error" style={{ margin: 0 }}>
          {label} paper account: could not be reached ({a.error}).
          {rejected && <> Alpaca rejected the keys in <code>{part === "trader" ? "TRADER" : "SWING"}_ALPACA_KEY_ID</code> / <code>{part === "trader" ? "TRADER" : "SWING"}_ALPACA_SECRET_KEY</code>: they were probably regenerated in Alpaca. Put the account&apos;s current keys in Vercel, redeploy, then test.</>}
        </p>
        <TestConnection part={part} />
      </div>
    );
  }
  return (
    <p className="small secondary" style={{ margin: "6px 0 0" }}>
      {label} trades Alpaca <b>paper</b> account <b>{a.accountNumber}</b> · equity ${a.equity.toLocaleString("en-US", { maximumFractionDigits: 0 })} · {a.status}. Check this number in the
      Alpaca dashboard: it must not be the account any other bot uses.
    </p>
  );
}
