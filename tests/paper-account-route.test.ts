import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/paper-account/route";

const auth = `Basic ${btoa("u:p")}`;
const req = (part: string, a: string | null = auth) => new Request(`http://x/api/paper-account?part=${part}`, { method: "POST", headers: a ? { authorization: a } : {} });

beforeEach(() => {
  vi.stubEnv("DASHBOARD_USER", "u");
  vi.stubEnv("DASHBOARD_PASSWORD", "p");
  vi.stubEnv("ALPACA_PAPER", "true");
  vi.stubEnv("TRADER_ALPACA_KEY_ID", "PKTRADER");
  vi.stubEnv("TRADER_ALPACA_SECRET_KEY", "s1");
  vi.stubEnv("SWING_ALPACA_KEY_ID", "PKSWING");
  vi.stubEnv("SWING_ALPACA_SECRET_KEY", "s2");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/paper-account (Test connection)", () => {
  it("needs the dashboard login and a valid part", async () => {
    expect((await POST(req("trader", null))).status).toBe(401);
    expect((await POST(req("live"))).status).toBe(422);
  });

  it("reports the account when the keys work, and never echoes them", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ account_number: "PA3SBMRMJ", status: "ACTIVE", equity: "100000", buying_power: "1", trading_blocked: false })));
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(req("trader"));
    const body = await res.json();
    expect(body).toMatchObject({ configured: true, accountNumber: "PA3SBMRMJ", status: "ACTIVE", equity: 100000 });
    expect(JSON.stringify(body)).not.toMatch(/PKTRADER|s1/);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(/paper-api\.alpaca\.markets\/v2\/account$/);
  });

  it("passes Alpaca's 401 through", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"message": "unauthorized."}', { status: 401 })));
    const body = await (await POST(req("swing"))).json();
    expect(body).toMatchObject({ configured: true, error: expect.stringMatching(/401 on GET \/v2\/account/) });
  });
});
