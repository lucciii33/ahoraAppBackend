// Suscripciones. En iPhone y Android las suscripciones digitales se cobran
// por la tienda (App Store / Google Play): así lo exigen Apple y Google. Para
// no hablar con dos tiendas por separado usamos RevenueCat, que valida los
// recibos de ambas y nos avisa por webhook.
//
// Flujo:
//   1. La app pide los planes a GET /api/billing/plans (textos aquí, precios
//      reales de la tienda) y abre la compra nativa con el SDK de RevenueCat,
//      identificándose con el _id del usuario.
//   2. La persona paga (o empieza la prueba gratis) con Face ID / Google.
//   3. RevenueCat avisa a POST /api/billing/webhook. Nosotros NO nos fiamos del
//      cuerpo del aviso: le preguntamos a RevenueCat el estado actual del
//      usuario y lo guardamos. GET /api/billing/status hace lo mismo bajo
//      demanda (por si el webhook tarda o, en local, no llega).
//
// Los planes viven aquí, en código (por ahora). `productId` es el id de la
// suscripción en App Store Connect y en Google Play; `entitlement`, el
// "derecho" que RevenueCat concede al comprarla.

const PLANS = [
  {
    id: "free",
    name: { es: "Gratis", en: "Free" },
    price: 0,
    currency: "usd",
    description: {
      es: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
      en: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
    },
    features: {
      es: ["Devocional del día", "Racha diaria", "Lorem ipsum dolor"],
      en: ["Daily devotional", "Daily streak", "Lorem ipsum dolor"],
    },
  },
  {
    id: "basic",
    name: { es: "Basic", en: "Basic" },
    // Solo de referencia, por si la tienda no responde: el precio que se
    // cobra es el que está configurado en App Store Connect / Google Play.
    price: 499,
    currency: "usd",
    trialDays: 5,
    productId: "ahora_basic_monthly",
    entitlement: "basic",
    description: {
      es: "Sed do eiusmod tempor incididunt ut labore et dolore.",
      en: "Sed do eiusmod tempor incididunt ut labore et dolore.",
    },
    features: {
      es: [
        "Devocional del día y racha",
        "Biblioteca completa de devocionales",
        "Compañero sin límite diario",
        "Lorem ipsum sit amet",
      ],
      en: [
        "Daily devotional and streak",
        "Full devotional library",
        "Unlimited Companion",
        "Lorem ipsum sit amet",
      ],
    },
  },
  {
    id: "pro",
    name: { es: "Pro", en: "Pro" },
    price: 999,
    currency: "usd",
    trialDays: 5,
    productId: "ahora_pro_monthly",
    entitlement: "pro",
    featured: true,
    description: {
      es: "Ut enim ad minim veniam, quis nostrud exercitation.",
      en: "Ut enim ad minim veniam, quis nostrud exercitation.",
    },
    features: {
      es: [
        "Todo lo de Basic",
        "Audio de cada devocional",
        "Planes de oración personalizados",
        "Soporte prioritario",
        "Lorem ipsum dolor sit",
      ],
      en: [
        "Everything in Basic",
        "Audio for every devotional",
        "Personal prayer plans",
        "Priority support",
        "Lorem ipsum dolor sit",
      ],
    },
  },
];

// Del más alto al más bajo: si alguien tiene dos activos, gana el mejor.
const RANKING = ["pro", "basic"];

// Solo los de pago: sin plan no hay "Gratis" para siempre, solo los días de
// prueba de services/access.js.
function publicPlans(locale) {
  const l = locale === "en" ? "en" : "es";
  return PLANS.filter((p) => p.price > 0).map((p) => ({
    id: p.id,
    name: p.name[l],
    description: p.description[l],
    features: p.features[l],
    price: p.price,
    currency: p.currency,
    trialDays: p.trialDays || 0,
    productId: p.productId || null,
    featured: Boolean(p.featured),
  }));
}

// Llaves PÚBLICAS del SDK (van dentro de la app, no son secretas). Se mandan
// desde aquí para no tener que publicar otra versión de la app al cambiarlas.
function sdkKeys() {
  return {
    ios: process.env.REVENUECAT_IOS_KEY || null,
    android: process.env.REVENUECAT_ANDROID_KEY || null,
  };
}

// Traduce lo que dice RevenueCat de un usuario a nuestro `billing`.
function billingFrom(subscriber, now = new Date()) {
  const ents = subscriber?.entitlements || {};
  const subs = subscriber?.subscriptions || {};
  const vigente = (e) => e && (!e.expires_date || new Date(e.expires_date) > now);

  for (const planId of RANKING) {
    const plan = PLANS.find((p) => p.id === planId);
    const ent = ents[plan.entitlement];
    if (!vigente(ent)) continue;
    const sub = subs[ent.product_identifier] || {};
    return {
      plan: plan.id,
      status: sub.period_type === "trial" ? "trial" : "active",
      store: sub.store || null,
      productId: ent.product_identifier || null,
      expiresAt: ent.expires_date ? new Date(ent.expires_date) : null,
      // Si canceló, RevenueCat marca cuándo lo detectó: ya no se renovará.
      willRenew: !sub.unsubscribe_detected_at,
    };
  }
  // Nada vigente: se queda en Gratis, recordando si alguna vez pagó.
  const tuvo = Object.keys(ents).length > 0;
  return {
    plan: "free",
    status: tuvo ? "expired" : null,
    store: null,
    productId: null,
    expiresAt: null,
    willRenew: null,
  };
}

async function fetchSubscriber(appUserId) {
  const res = await fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
    {
      headers: {
        Authorization: `Bearer ${process.env.REVENUECAT_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );
  if (!res.ok) {
    throw new Error(`RevenueCat respondió ${res.status}`);
  }
  const body = await res.json();
  return body.subscriber;
}

// Pregunta a RevenueCat y guarda el resultado. Sin llave secreta (en local,
// antes de configurar nada) no toca al usuario.
async function syncUser(user) {
  if (!process.env.REVENUECAT_SECRET_KEY) return user;
  const subscriber = await fetchSubscriber(String(user._id));
  const b = billingFrom(subscriber);
  for (const [k, v] of Object.entries(b)) user.set(`billing.${k}`, v);
  await user.save();
  return user;
}

// RevenueCat manda en cada webhook el valor exacto que pongamos en su panel
// como cabecera Authorization. Comparación en tiempo constante.
function webhookAuthorized(header) {
  const secret = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!secret || !header) return false;
  const crypto = require("crypto");
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = {
  PLANS,
  publicPlans,
  sdkKeys,
  billingFrom,
  syncUser,
  webhookAuthorized,
};
