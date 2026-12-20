const jwt = require("jsonwebtoken");
const asyncHandler = require("express-async-handler");
const User = require("../model/userModel");
const Conversation = require("../model/ConversationModel");
const Progress = require("../model/ProgressModel");
const Device = require("../model/DeviceModel");
const Notification = require("../model/NotificationModel");
const { sendLoginCode, DRIVER } = require("../services/mailer");
const { normalizarHora, zonaValida } = require("../services/reminders");
const {
  generateCode,
  hashCode,
  isExpired,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
} = require("../services/otp");

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET_NODE, { expiresIn: "60d" });

// Edad cumplida a partir de la fecha de nacimiento (null si no la dio).
const edadDe = (birthDate) => {
  if (!birthDate) return null;
  const hoy = new Date();
  let edad = hoy.getFullYear() - birthDate.getFullYear();
  const mes = hoy.getMonth() - birthDate.getMonth();
  if (mes < 0 || (mes === 0 && hoy.getDate() < birthDate.getDate())) edad--;
  return edad;
};

// Forma pública del usuario (sin secretos).
const publicUser = (u, token) => ({
  _id: u._id,
  firstName: u.firstName,
  lastName: u.lastName,
  email: u.email,
  birthDate: u.birthDate,
  age: edadDe(u.birthDate), // calculada, para que la app no repita la cuenta
  country: u.country,
  locale: u.locale,
  timezone: u.timezone || null,
  onboarding: u.onboarding,
  streak: u.streak,
  plan: u.billing?.plan || "free",
  ...(token ? { token } : {}),
});

function isValidEmail(email) {
  return email && email.includes("@") && email.includes(".");
}

// @desc  Pedir un código de acceso al email. Crea el usuario si no existe.
// @route POST /api/auth/request-code
// @access Public
const requestCode = asyncHandler(async (req, res) => {
  const email = (req.body.email || "").toLowerCase().trim();
  const firstName = (req.body.firstName || "").trim();
  const locale = req.body.locale === "en" ? "en" : "es";

  if (!isValidEmail(email)) {
    res.status(400);
    throw new Error("Introduce un correo válido.");
  }

  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      email,
      firstName: firstName || email.split("@")[0],
      locale,
    });
  }

  const code = generateCode();
  user.loginCode = {
    hash: hashCode(code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    attempts: 0,
  };
  await user.save();

  await sendLoginCode(email, code, locale);

  const payload = {
    ok: true,
    email,
    isNew: !user.onboarding?.completed,
    message: "Te enviamos un código a tu correo.",
  };
  // En desarrollo con driver stub, devolvemos el código para probar sin email.
  if (DRIVER === "stub" && process.env.NODE_ENV !== "production") {
    payload.devCode = code;
  }
  res.status(200).json(payload);
});

// @desc  Verificar el código y entregar el token.
// @route POST /api/auth/verify-code
// @access Public
const verifyCode = asyncHandler(async (req, res) => {
  const email = (req.body.email || "").toLowerCase().trim();
  const code = (req.body.code || "").trim();

  if (!isValidEmail(email) || !code) {
    res.status(400);
    throw new Error("Faltan datos.");
  }

  const user = await User.findOne({ email });
  if (!user || !user.loginCode?.hash) {
    res.status(400);
    throw new Error("Solicita un código primero.");
  }

  if (isExpired(user.loginCode.expiresAt)) {
    res.status(400);
    throw new Error("El código caducó. Pide uno nuevo.");
  }

  if (user.loginCode.attempts >= MAX_ATTEMPTS) {
    res.status(429);
    throw new Error("Demasiados intentos. Pide un código nuevo.");
  }

  if (hashCode(code) !== user.loginCode.hash) {
    user.loginCode.attempts += 1;
    await user.save();
    res.status(400);
    throw new Error("Código incorrecto.");
  }

  // Éxito: invalidar el código.
  user.loginCode = { hash: undefined, expiresAt: undefined, attempts: 0 };
  await user.save();

  res.status(200).json(publicUser(user, generateToken(user._id)));
});

// @desc  Usuario actual.
// @route GET /api/auth/me
// @access Private
const getMe = asyncHandler(async (req, res) => {
  res.status(200).json(publicUser(req.user));
});

// @desc  Actualizar perfil / onboarding (nombre, idioma, preferencias).
// @route PUT /api/auth/me
// @access Private
const updateMe = asyncHandler(async (req, res) => {
  const user = req.user;
  const { firstName, lastName, birthDate, country, locale, timezone, onboarding } =
    req.body;

  if (typeof firstName === "string" && firstName.trim())
    user.firstName = firstName.trim();
  // El apellido y el país sí admiten "": son opcionales y se pueden borrar.
  if (typeof lastName === "string") user.lastName = lastName.trim();
  if (typeof country === "string") user.country = country.trim();

  // `null` borra la fecha; cualquier otra cosa tiene que ser una fecha real y
  // plausible, para que un dedazo no deje al usuario con 300 años.
  if (birthDate === null) {
    user.birthDate = null;
  } else if (birthDate !== undefined) {
    const fecha = new Date(birthDate);
    const edad = edadDe(fecha);
    if (isNaN(fecha.getTime()) || edad === null || edad < 0 || edad > 120) {
      res.status(400);
      throw new Error("Fecha de nacimiento inválida.");
    }
    user.birthDate = fecha;
  }

  if (locale === "es" || locale === "en") user.locale = locale;

  // La zona horaria normalmente llega sola al registrar el teléfono, pero se
  // acepta aquí también para que la app pueda corregirla sin push.
  if (typeof timezone === "string" && zonaValida(timezone)) {
    user.timezone = timezone;
  }

  if (onboarding && typeof onboarding === "object") {
    // La hora se guarda normalizada a HH:MM: el barrido de recordatorios la
    // compara contra la hora local del aparato y "6:30" no casa con "06:30".
    // Si llega ilegible, nos quedamos con la que ya había.
    const horaPedida =
      onboarding.reminderTime !== undefined
        ? normalizarHora(onboarding.reminderTime)
        : null;

    user.onboarding = {
      completed:
        onboarding.completed ?? user.onboarding?.completed ?? false,
      entregar: onboarding.entregar ?? user.onboarding?.entregar ?? [],
      reminderTime:
        horaPedida ??
        normalizarHora(user.onboarding?.reminderTime) ??
        "06:30",
      reminderEnabled:
        typeof onboarding.reminderEnabled === "boolean"
          ? onboarding.reminderEnabled
          : user.onboarding?.reminderEnabled !== false,
    };
  }
  await user.save();
  res.status(200).json(publicUser(user));
});

// @desc    Eliminar la cuenta y todos sus datos (lo exige la App Store).
// @route   DELETE /api/auth/me
// @access  Private
const deleteMe = asyncHandler(async (req, res) => {
  const id = req.user._id;
  // Primero lo que cuelga del usuario; el usuario al final, para que un
  // fallo a mitad se pueda reintentar con la misma sesión.
  await Promise.all([
    Conversation.deleteMany({ user: id }),
    Progress.deleteMany({ user: id }),
    Device.deleteMany({ user: id }),
    Notification.deleteMany({ user: id }),
  ]);
  await User.deleteOne({ _id: id });
  res.status(200).json({ ok: true });
});

module.exports = { requestCode, verifyCode, getMe, updateMe, deleteMe };
