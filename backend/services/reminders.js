require("colors");

const User = require("../model/userModel");
const Device = require("../model/DeviceModel");
const Notification = require("../model/NotificationModel");
const { sendPush } = require("./push");

// El recordatorio diario: "tu momento con Dios", a la hora que la persona
// eligió en el onboarding (`onboarding.reminderTime`, HH:MM de 24h).
//
// La hora es LOCAL de quien recibe, no del servidor. Como cada persona puede
// estar en una zona distinta, no se puede resolver con una consulta a Mongo:
// el barrido trae a los candidatos (los que tienen algún teléfono registrado)
// y compara la hora en la zona de cada uno con `Intl`.

// Zona de reserva para quien aún no ha registrado aparato con zona horaria.
const TZ_RESERVA = process.env.APP_TZ || "America/New_York";

// Cuánto rato después de la hora elegida seguimos considerando el aviso
// "pendiente". Da margen para que un despliegue, un reinicio o unos minutos
// de servidor caído no dejen a nadie sin su recordatorio: al primer barrido
// que vuelva, sale. Pasado ese rato el aviso se da por perdido — más vale no
// avisar que avisar a las 3 de la tarde de un momento que era a las 6:30.
const MARGEN_MIN = Number(process.env.REMINDER_GRACE_MINUTES || 60);

// ── Hora local ────────────────────────────────────────────────────────────
const cacheFmt = new Map();

// Formateador por zona, cacheado: construir un Intl.DateTimeFormat es caro y
// el barrido lo pide una vez por usuario, cada pocos minutos.
function formateador(timeZone) {
  let f = cacheFmt.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23", // 00–23; con hour12:false hay Node que da "24" a medianoche
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    cacheFmt.set(timeZone, f);
  }
  return f;
}

// ¿Existe esa zona? Una cadena inventada haría reventar a `Intl`, y el dato
// viene del teléfono: no nos fiamos.
function zonaValida(tz) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// { ymd: "2026-08-27", minutos: 390 } de un instante, en la zona pedida.
function horaLocal(date, timeZone) {
  const p = Object.fromEntries(
    formateador(timeZone)
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  );
  return {
    ymd: `${p.year}-${p.month}-${p.day}`,
    minutos: Number(p.hour) * 60 + Number(p.minute),
  };
}

// "6:30" -> 390. Devuelve null si no se entiende, para no avisar a lo loco.
function minutosDeHora(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

// "6:30" -> "06:30". La app manda ya con cero delante, pero los usuarios
// viejos tienen el default antiguo guardado sin él.
function normalizarHora(hhmm) {
  const total = minutosDeHora(hhmm);
  if (total === null) return null;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(
    total % 60
  ).padStart(2, "0")}`;
}

// ── ¿Le toca ahora? ───────────────────────────────────────────────────────
// Devuelve la fecha local del aviso (YYYY-MM-DD) si toca, o null.
//
// El "día del aviso" no es el día de hoy sino el del momento en que tocaba:
// si alguien pide las 23:45 y el barrido lo alcanza a las 00:05, el aviso
// pertenece a AYER. Sin esa distinción, el guardia anti-repetición se salta
// justo en el cambio de día y esa persona recibe el aviso dos veces.
function avisoPendiente(usuario, ahora = new Date()) {
  const objetivo = minutosDeHora(usuario.onboarding?.reminderTime);
  if (objetivo === null) return null;

  const tz = zonaValida(usuario.timezone) ? usuario.timezone : TZ_RESERVA;
  const { minutos } = horaLocal(ahora, tz);

  // Distancia desde que tocaba, dando la vuelta al reloj.
  const desde = (minutos - objetivo + 1440) % 1440;
  if (desde >= MARGEN_MIN) return null;

  const cuandoTocaba = new Date(ahora.getTime() - desde * 60_000);
  return horaLocal(cuandoTocaba, tz).ymd;
}

// ── El texto del aviso ────────────────────────────────────────────────────
// Rota con el día para que no sea la misma frase cada mañana. Es copy fijo a
// propósito: el push tiene que salir aunque el contenido del día aún no se
// haya generado, y el detalle ya espera dentro de la app.
const TEXTOS = [
  {
    es: { title: "Tu momento con Dios", body: "Te espera una palabra nueva para hoy." },
    en: { title: "Your time with God", body: "A new word is waiting for you today." },
  },
  {
    es: { title: "Amanece", body: "Respira. Hay una oración lista para ti." },
    en: { title: "Sunrise", body: "Breathe. There is a prayer ready for you." },
  },
  {
    es: { title: "AHORA", body: "Un paso de paz para tu día. Entra cuando puedas." },
    en: { title: "AHORA", body: "A step of peace for your day. Come in when you can." },
  },
  {
    es: { title: "Es tu hora", body: "Deja lo que pesa. Lo ponemos en Sus manos." },
    en: { title: "It is your time", body: "Set down what weighs on you. We place it in His hands." },
  },
];

// Índice estable por fecha: todo el mundo ve el mismo texto el mismo día, y
// cambia cada jornada sin guardar nada. Devuelve el par completo { es, en }:
// el push sale en el idioma de la persona, pero el aviso que queda en la
// bandeja se guarda en los dos, como el resto del contenido de la app.
function textoDelDia(ymd) {
  const dias = Math.floor(Date.parse(`${ymd}T12:00:00Z`) / 86_400_000);
  return TEXTOS[Math.abs(dias) % TEXTOS.length];
}

// ── El barrido ────────────────────────────────────────────────────────────

// Manda el recordatorio de una persona: push a todos sus teléfonos, aviso en
// la bandeja de la app, y sello para no repetir. Devuelve qué pasó.
async function enviarRecordatorio(usuario, diaDelAviso) {
  const aparatos = await Device.find({
    user: usuario._id,
    disabledAt: null,
  }).select("token");

  if (!aparatos.length) return { skipped: "sin-aparatos" };

  const copy = textoDelDia(diaDelAviso);
  const suyo = copy[usuario.locale === "en" ? "en" : "es"];

  const { sent, invalidTokens } = await sendPush(
    aparatos.map((d) => d.token),
    {
      title: suyo.title,
      body: suyo.body,
      data: { type: "daily-reminder", day: diaDelAviso },
    }
  );

  // Los tokens que FCM ya no reconoce (app desinstalada) se dan de baja para
  // que el próximo barrido no los vuelva a intentar.
  if (invalidTokens.length) {
    await Device.updateMany(
      { token: { $in: invalidTokens } },
      { $set: { disabledAt: new Date() } }
    );
  }

  // El mismo aviso queda en la bandeja ("La voz de AHORA") para quien tenga
  // el push apagado o lo descarte sin abrirlo.
  await Notification.create({
    user: usuario._id,
    icon: "sun",
    tint: "gold",
    title: { es: copy.es.title, en: copy.en.title },
    body: { es: copy.es.body, en: copy.en.body },
  });

  // El sello va al final y con la fecha del aviso, no la de hoy.
  await User.updateOne(
    { _id: usuario._id },
    {
      $set: {
        "push.lastReminderOn": diaDelAviso,
        "push.lastReminderAt": new Date(),
      },
    }
  );

  return { sent, aparatos: aparatos.length };
}

// Un pase completo: mira quién tiene el aviso pendiente y lo manda.
// Es idempotente — se puede llamar cada minuto sin que nadie reciba de más.
async function runReminderTick(ahora = new Date()) {
  // Solo miramos a quien tiene algún teléfono registrado: sin aparato no hay
  // push que mandar, y eso acota el barrido a los usuarios activos de verdad.
  const conAparato = await Device.distinct("user", { disabledAt: null });
  if (!conAparato.length) return { revisados: 0, enviados: 0 };

  const candidatos = await User.find({
    _id: { $in: conAparato },
    "onboarding.completed": true,
    "onboarding.reminderEnabled": { $ne: false },
  }).select("locale timezone onboarding.reminderTime push.lastReminderOn");

  let enviados = 0;
  for (const usuario of candidatos) {
    const dia = avisoPendiente(usuario, ahora);
    if (!dia) continue;
    if (usuario.push?.lastReminderOn === dia) continue; // ya salió

    try {
      const r = await enviarRecordatorio(usuario, dia);
      if (r.sent) enviados++;
    } catch (err) {
      // Un fallo con una persona no puede dejar sin aviso a las demás.
      console.error(
        `⚠️  [AHORA] recordatorio falló para ${usuario._id}: ${err.message}`.red
      );
    }
  }

  return { revisados: candidatos.length, enviados };
}

module.exports = {
  runReminderTick,
  enviarRecordatorio,
  avisoPendiente,
  normalizarHora,
  minutosDeHora,
  horaLocal,
  zonaValida,
  textoDelDia,
  TZ_RESERVA,
  MARGEN_MIN,
};
