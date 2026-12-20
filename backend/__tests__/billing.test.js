const { billingFrom, webhookAuthorized } = require("../services/billing");

const now = new Date("2026-12-20T12:00:00Z");
const futuro = "2027-01-20T12:00:00Z";
const pasado = "2026-11-20T12:00:00Z";

describe("billingFrom (RevenueCat -> billing)", () => {
  test("sin compras: Gratis", () => {
    expect(billingFrom({ entitlements: {}, subscriptions: {} }, now)).toMatchObject({
      plan: "free",
      status: null,
    });
  });

  test("Pro en prueba gratis", () => {
    const b = billingFrom(
      {
        entitlements: { pro: { expires_date: futuro, product_identifier: "ahora_pro_monthly" } },
        subscriptions: { ahora_pro_monthly: { period_type: "trial", store: "app_store" } },
      },
      now
    );
    expect(b).toMatchObject({ plan: "pro", status: "trial", store: "app_store" });
    expect(b.expiresAt.toISOString()).toBe("2027-01-20T12:00:00.000Z");
  });

  test("Basic pagando", () => {
    expect(
      billingFrom(
        {
          entitlements: { basic: { expires_date: futuro, product_identifier: "ahora_basic_monthly" } },
          subscriptions: { ahora_basic_monthly: { period_type: "normal", store: "play_store" } },
        },
        now
      )
    ).toMatchObject({ plan: "basic", status: "active" });
  });

  test("con Basic y Pro vigentes gana Pro", () => {
    expect(
      billingFrom(
        {
          entitlements: {
            basic: { expires_date: futuro, product_identifier: "ahora_basic_monthly" },
            pro: { expires_date: futuro, product_identifier: "ahora_pro_monthly" },
          },
          subscriptions: {},
        },
        now
      ).plan
    ).toBe("pro");
  });

  test("vencida: vuelve a Gratis como expirada", () => {
    expect(
      billingFrom(
        {
          entitlements: { pro: { expires_date: pasado, product_identifier: "ahora_pro_monthly" } },
          subscriptions: {},
        },
        now
      )
    ).toMatchObject({ plan: "free", status: "expired" });
  });
});

describe("webhookAuthorized", () => {
  const antes = process.env.REVENUECAT_WEBHOOK_AUTH;
  afterAll(() => (process.env.REVENUECAT_WEBHOOK_AUTH = antes));

  test("acepta solo la cabecera exacta", () => {
    process.env.REVENUECAT_WEBHOOK_AUTH = "Bearer secreto";
    expect(webhookAuthorized("Bearer secreto")).toBe(true);
    expect(webhookAuthorized("Bearer otro")).toBe(false);
    expect(webhookAuthorized(undefined)).toBe(false);
  });

  test("sin secreto configurado rechaza todo", () => {
    delete process.env.REVENUECAT_WEBHOOK_AUTH;
    expect(webhookAuthorized("")).toBe(false);
    expect(webhookAuthorized("x")).toBe(false);
  });
});
