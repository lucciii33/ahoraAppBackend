const asyncHandler = require("express-async-handler");
const User = require("../model/userModel");
const billing = require("../services/billing");
const { registrarApertura, accessOf } = require("../services/access");

const status = (u) => ({
  plan: u.billing?.plan || "free",
  status: u.billing?.status || null,
  expiresAt: u.billing?.expiresAt || null,
});

// @desc  "Abrí la app": cuenta el día gratis y devuelve el acceso. La app lo
//        llama al arrancar y al volver a primer plano.
// @route POST /api/billing/open
// @access Private
const open = asyncHandler(async (req, res) => {
  const u = req.user;
  // Si la suscripción ya debería haber vencido y aún no llegó el webhook,
  // se confirma con RevenueCat antes de decidir.
  if (u.billing?.expiresAt && u.billing.expiresAt < new Date()) {
    try {
      await billing.syncUser(u);
    } catch (e) {
      console.error("RevenueCat:", e.message);
    }
  }
  if (registrarApertura(u)) await u.save();
  res.status(200).json(accessOf(u));
});

// @desc  Ya vio el pop-up "Comienza gratis" (no se vuelve a mostrar).
// @route POST /api/billing/intro-seen
// @access Private
const introSeen = asyncHandler(async (req, res) => {
  if (!req.user.access?.introSeenAt) {
    req.user.set("access.introSeenAt", new Date());
    await req.user.save();
  }
  res.status(200).json(accessOf(req.user));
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
  res.status(200).json({ ...status(req.user), access: accessOf(req.user) });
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

module.exports = { open, introSeen, getPlans, getStatus, webhook };
