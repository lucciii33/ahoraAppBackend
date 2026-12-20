const asyncHandler = require("express-async-handler");
const User = require("../model/userModel");
const billing = require("../services/billing");

const status = (u) => ({
  plan: u.billing?.plan || "free",
  status: u.billing?.status || null,
  expiresAt: u.billing?.expiresAt || null,
});

// @desc  Planes (en el idioma de quien llama) + llaves públicas del SDK.
// @route GET /api/billing/plans
// @access Private
const getPlans = asyncHandler(async (req, res) => {
  res.status(200).json({
    plans: billing.publicPlans(req.user.locale),
    current: req.user.billing?.plan || "free",
    sdkKeys: billing.sdkKeys(),
  });
});

// @desc  Plan actual, confirmado con RevenueCat. La app lo llama tras comprar
//        o restaurar.
// @route GET /api/billing/status
// @access Private
const getStatus = asyncHandler(async (req, res) => {
  try {
    await billing.syncUser(req.user);
  } catch (e) {
    // Si RevenueCat no responde se devuelve lo último que sabíamos.
    console.error("RevenueCat:", e.message);
  }
  res.status(200).json(status(req.user));
});

// @desc  Aviso de RevenueCat (compra, renovación, cancelación, fin de prueba…).
// @route POST /api/billing/webhook
// @access Cabecera Authorization compartida con RevenueCat
const webhook = asyncHandler(async (req, res) => {
  if (!billing.webhookAuthorized(req.headers.authorization)) {
    return res.status(401).json({ message: "No autorizado" });
  }
  const event = req.body?.event || {};
  // El app_user_id es el _id de Mongo (la app se identifica así). Puede venir
  // también en aliases si el usuario compró antes de iniciar sesión.
  const ids = [event.app_user_id, ...(event.aliases || [])].filter((x) =>
    /^[a-f0-9]{24}$/i.test(x || "")
  );
  const user = ids.length ? await User.findOne({ _id: { $in: ids } }) : null;
  if (user) await billing.syncUser(user);
  // 200 también si no hay usuario (p. ej. eventos de prueba del panel): si no,
  // RevenueCat lo reintentaría para siempre.
  res.status(200).json({ received: true });
});

module.exports = { getPlans, getStatus, webhook };
