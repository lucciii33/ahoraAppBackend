const { horaLocal, zonaValida, TZ_RESERVA } = require("./reminders");

// Quién puede usar la app.
//
// Con plan (Basic o Pro, pagando o en prueba de la tienda): todo abierto.
// Sin plan: FREE_DAYS días gratis, contados como días DISTINTOS en que abre la
// app — igual que el camino, que avanza al abrir y no por calendario. El día
// FREE_DAYS + 1 la app se bloquea hasta que se suscriba.
//
// Lo decide el backend (y no el teléfono) para que cambiar la hora del móvil
// o reinstalar no sirva de nada: las rutas de contenido responden 402.

const FREE_DAYS = Number(process.env.FREE_DAYS || 3);

const tienePlan = (u) => ["basic", "pro"].includes(u.billing?.plan);

// Fecha local de la persona (su zona, o la del producto si no la sabemos).
function hoyDe(user, ahora = new Date()) {
  const tz = zonaValida(user.timezone) ? user.timezone : TZ_RESERVA;
  return horaLocal(ahora, tz).ymd;
}

// Anota que hoy abrió la app. Idempotente: varias veces el mismo día cuentan
// una. Devuelve true si cambió algo (para saber si hay que guardar).
function registrarApertura(user, ahora = new Date()) {
  const hoy = hoyDe(user, ahora);
  if (user.access?.lastOpenDay === hoy) return false;
  user.set("access.lastOpenDay", hoy);
  user.set("access.daysUsed", (user.access?.daysUsed || 0) + 1);
  return true;
}

function accessOf(user) {
  const paid = tienePlan(user);
  const used = user.access?.daysUsed || 0;
  const locked = !paid && used > FREE_DAYS;
  return {
    plan: user.billing?.plan || "free",
    status: user.billing?.status || null,
    locked,
    freeDays: FREE_DAYS,
    // Días gratis que le quedan DESPUÉS de hoy (0 = hoy es el último).
    daysLeft: paid ? null : Math.max(0, FREE_DAYS - used),
    // Pop-up "Comienza gratis": una vez, a quien aún no tiene plan.
    showIntro: !paid && !locked && !user.access?.introSeenAt,
  };
}

// Va después de `protect` en las rutas de contenido.
const requireAccess = (req, res, next) => {
  if (accessOf(req.user).locked) {
    res.status(402);
    return next(Object.assign(new Error("Tus días gratis terminaron."), { code: "PAYWALL" }));
  }
  next();
};

module.exports = { FREE_DAYS, registrarApertura, accessOf, requireAccess, hoyDe };
