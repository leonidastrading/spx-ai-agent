import { NextResponse } from "next/server";
import { checkBasicAuth } from "@/lib/auth";
import { paperAccountSummary, type BrokerPart } from "@/lib/paper-broker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Test connection" for a part's own Alpaca paper account: one account read with the keys this deployment
 * has. Returns the account number and status, or Alpaca's error. Never returns the keys.
 */
export async function POST(request: Request) {
  if (!checkBasicAuth(request.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const part = new URL(request.url).searchParams.get("part");
  if (part !== "trader" && part !== "swing") return NextResponse.json({ error: "part must be trader or swing" }, { status: 422 });
  const summary = await paperAccountSummary(part as BrokerPart);
  return NextResponse.json({ ...summary, checkedAt: new Date().toISOString() });
}
