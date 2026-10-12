const asyncHandler = require("express-async-handler");
const Device = require("../model/DeviceModel");
const {
  zonaValida,
  avisoPendiente,
  textoDelDia,
  normalizarHora,
} = require("../services/reminders");
const { sendPush } = require("../services/push");

// Registro de teléfonos para las notificaciones push. La app llama a esto en
// cada arranque con sesión abierta: así el token (que Firebase rota por su
// cuenta) y la zona horaria (que cambia si la persona viaja) se mantienen al
// día sin que nadie tenga que hacer nada.

// @desc  Registrar / refrescar el teléfono de quien llama.
// @route POST /api/devices
// @access Private
const registerDevice = asyncHandler(async (req, res) => {
  const token = (req.body.token || "").trim();
  const platform = req.body.platform;
  const timezone = (req.body.timezone || "").trim();
  const locale = req.body.locale === "en" ? "en" : "es";

  if (!token) {
    res.status(400);
    throw new Error("Falta el token del dispositivo.");
  }
  if (platform !== "ios" && platform !== "android") {
    res.status(400);
    throw new Error("Plataforma inválida.");
  }

  const device = await Device.findOneAndUpdate(
    { token },
    {
      $set: {
        // Si el token ya existía con otra cuenta (alguien cerró sesión y entró
        // otra persona en el mismo teléfono), se reasigna: el aparato es de
        // quien lo está usando ahora.
        user: req.user._id,
        platform,
        locale,
        lastSeenAt: new Date(),
        disabledAt: null,
        ...(zonaValida(timezone) ? { timezone } : {}),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  // La zona del usuario es la del último aparato que dio señales: es la mejor
  // pista de dónde está ahora mismo, y es lo que usa el barrido diario.
  if (zonaValida(timezone) && req.user.timezone !== timezone) {
    req.user.timezone = timezone;
    await req.user.save();
  }

  res.status(200).json({
    ok: true,
    device: {
      _id: device._id,
      platform: device.platform,
      timezone: device.timezone,
    },
    // Se lo devolvemos para que la app pueda enseñar a qué hora sonará y en
    // qué zona quedó, sin tener que adivinarlo.
    reminderTime: normalizarHora(req.user.onboarding?.reminderTime),
    reminderEnabled: req.user.onboarding?.reminderEnabled !== false,
  });
});

// @desc  Dar de baja un teléfono (cierre de sesión).
// @route DELETE /api/devices
// @access Private
const unregisterDevice = asyncHandler(async (req, res) => {
  const token = (req.body.token || req.query.token || "").trim();
  if (!token) {
    res.status(400);
    throw new Error("Falta el token del dispositivo.");
  }
  // Acotado al dueño: nadie puede desregistrar el teléfono de otra persona.
  await Device.deleteOne({ token, user: req.user._id });
  res.status(200).json({ ok: true });
});

// @desc  Mandarse un push de prueba a uno mismo.
// @route POST /api/devices/test
// @access Private
//
// Sirve para comprobar toda la cadena (credenciales, token, permisos del
// teléfono) sin esperar a la hora del recordatorio. Manda solo a los aparatos
// de quien llama, así que no hay forma de molestar a nadie más.
const sendTestPush = asyncHandler(async (req, res) => {
  const aparatos = await Device.find({
    user: req.user._id,
    disabledAt: null,
  }).select("token");

  if (!aparatos.length) {
    res.status(400);
    throw new Error("No tienes ningún dispositivo registrado.");
  }

  const en = req.user.locale === "en";
  const { sent, failed, invalidTokens, stub } = await sendPush(
    aparatos.map((d) => d.token),
    {
      title: en ? "AHORA — test" : "AHORA — prueba",
      body: en
        ? "Push is working. See you at your time."
        : "El push funciona. Nos vemos a tu hora.",
      data: { type: "test" },
    }
  );

  if (invalidTokens.length) {
    await Device.updateMany(
      { token: { $in: invalidTokens } },
      { $set: { disabledAt: new Date() } }
    );
  }

  res.status(200).json({
    ok: true,
    stub: Boolean(stub),
    devices: aparatos.length,
    sent,
    failed,
    invalid: invalidTokens.length,
  });
});

// @desc  Ver cómo ha quedado el recordatorio de quien llama.
// @route GET /api/devices/reminder
// @access Private
//
// La app lo usa para explicar el estado en Ajustes ("suena a las 6:30, hora de
// Ciudad de México") y para diagnosticar cuando alguien dice que no le llega.
const getReminderStatus = asyncHandler(async (req, res) => {
  const activos = await Device.countDocuments({
    user: req.user._id,
    disabledAt: null,
  });
  const dia = avisoPendiente(req.user);

  res.status(200).json({
    reminderTime: normalizarHora(req.user.onboarding?.reminderTime),
    reminderEnabled: req.user.onboarding?.reminderEnabled !== false,
    timezone: req.user.timezone || null,
    devices: activos,
    lastReminderOn: req.user.push?.lastReminderOn || null,
    lastReminderAt: req.user.push?.lastReminderAt || null,
    // `true` si ahora mismo está dentro de su ventana y aún no ha salido.
    pending: Boolean(dia && req.user.push?.lastReminderOn !== dia),
    preview: dia ? textoDelDia(dia) : null,
  });
});

module.exports = {
  registerDevice,
  unregisterDevice,
  sendTestPush,
  getReminderStatus,
};
