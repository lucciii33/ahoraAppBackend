const jwt = require("jsonwebtoken");
const asyncHandler = require("express-async-handler");
const User = require("../model/userModel");
const DailyEntry = require("../model/DailyEntryModel");
const Devotional = require("../model/DevotionalModel");
const { sendLoginCode, DRIVER } = require("../services/mailer");
const {
  generateCode,
  hashCode,
  isExpired,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
} = require("../services/otp");
const { aDia, aDocumentos, normalizar } = require("../services/content");

// ─────────────────────────────────────────────────────────────────
//  Login del panel
// ─────────────────────────────────────────────────────────────────
// Mismo código por email que la app, con dos diferencias:
//   · NUNCA crea cuentas: solo manda código si el email ya es de un admin.
//   · La sesión dura 7 días, no 60: desde aquí se cambia lo que leen todos.
// La respuesta de request-code es igual exista o no el admin, para que el
// formulario no sirva para averiguar quién lo es.

const ADMIN_TOKEN_TTL = "7d";
const RESPUESTA_GENERICA = {
  ok: true,
  message: "Si ese correo es de un administrador, le llegó un código.",
};

const adminPublico = (u) => ({
  _id: u._id,
  firstName: u.firstName,
  email: u.email,
  role: u.role,
});

// @route POST /api/admin/auth/request-code   { email }
const requestAdminCode = asyncHandler(async (req, res) => {
  const email = (req.body.email || "").toLowerCase().trim();
  const user = email ? await User.findOne({ email, role: "admin" }) : null;
  if (!user) return res.status(200).json(RESPUESTA_GENERICA);

  const code = generateCode();
  user.loginCode = {
    hash: hashCode(code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    attempts: 0,
  };
  await user.save();
  await sendLoginCode(email, code, user.locale || "es");

  const payload = { ...RESPUESTA_GENERICA };
  if (DRIVER === "stub" && process.env.NODE_ENV !== "production") {
    payload.devCode = code;
  }
  res.status(200).json(payload);
});

// @route POST /api/admin/auth/verify-code   { email, code }
const verifyAdminCode = asyncHandler(async (req, res) => {
  const email = (req.body.email || "").toLowerCase().trim();
  const code = String(req.body.code || "").trim();

  const user = email ? await User.findOne({ email, role: "admin" }) : null;
  if (!user || !code || !user.loginCode?.hash) {
    res.status(400);
    throw new Error("Código incorrecto o caducado. Pide uno nuevo.");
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

  user.loginCode = { hash: undefined, expiresAt: undefined, attempts: 0 };
  await user.save();

  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET_NODE, {
    expiresIn: ADMIN_TOKEN_TTL,
  });
  res.status(200).json({ ...adminPublico(user), token });
});

// @route GET /api/admin/me
const adminMe = asyncHandler(async (req, res) => {
  res.status(200).json(adminPublico(req.user));
});

// ─────────────────────────────────────────────────────────────────
//  Días del camino
// ─────────────────────────────────────────────────────────────────

const devocionalDe = (entry) =>
  Devotional.findOne(
    entry.reflection?.devotional
      ? { _id: entry.reflection.devotional }
      : { dayNumber: entry.dayNumber }
  );

const numeroValido = (req, res) => {
  const n = parseInt(req.params.n, 10);
  if (!Number.isInteger(n) || n < 1) {
    res.status(400);
    throw new Error("Número de día inválido.");
  }
  return n;
};

// Lanza 400 con todos los errores juntos, para que el panel los muestre de una.
const exigirValido = (res, errores) => {
  if (!errores.length) return;
  res.status(400);
  const err = new Error(errores.join(" "));
  throw err;
};

// @desc  Lista de días, ligera: lo justo para la tabla del panel.
// @route GET /api/admin/days
const listDays = asyncHandler(async (req, res) => {
  const [entries, devotionals] = await Promise.all([
    DailyEntry.find()
      .sort({ dayNumber: 1 })
      .select("dayNumber reflection.devotional updatedAt")
      .lean(),
    Devotional.find().select("dayNumber quote updatedAt").lean(),
  ]);
  const porDia = new Map(devotionals.map((d) => [d.dayNumber, d]));

  res.status(200).json(
    entries.map((e) => {
      const d = porDia.get(e.dayNumber);
      const masReciente = [e.updatedAt, d?.updatedAt].filter(Boolean).sort().pop();
      return {
        dayNumber: e.dayNumber,
        quote: aDia(e, d).reflection.quote,
        updatedAt: masReciente || null,
      };
    })
  );
});

// @desc  Un día completo, en la forma que edita el panel.
// @route GET /api/admin/days/:n
const getDay = asyncHandler(async (req, res) => {
  const n = numeroValido(req, res);
  const entry = await DailyEntry.findOne({ dayNumber: n });
  if (!entry) {
    res.status(404);
    throw new Error(`El Día ${n} no existe.`);
  }
  res.status(200).json(aDia(entry, await devocionalDe(entry)));
});

// @desc  Guardar un día existente (sus estaciones y su Lección juntas).
// @route PUT /api/admin/days/:n
const updateDay = asyncHandler(async (req, res) => {
  const n = numeroValido(req, res);
  const entry = await DailyEntry.findOne({ dayNumber: n });
  if (!entry) {
    res.status(404);
    throw new Error(`El Día ${n} no existe.`);
  }

  const { dia, errores, sinIngles } = normalizar(req.body, n);
  exigirValido(res, errores);
  const docs = aDocumentos(dia);

  // La Lección se actualiza (o se recrea si faltara) y el día queda enlazado.
  let devotional = await devocionalDe(entry);
  if (devotional) {
    devotional.set(docs.devotional);
    await devotional.save();
  } else {
    devotional = await Devotional.create(docs.devotional);
  }

  entry.set({
    ...docs.entry,
    reflection: { ...docs.entry.reflection, devotional: devotional._id },
  });
  await entry.save();

  res.status(200).json({ day: aDia(entry, devotional), sinIngles });
});

// @desc  Crear un día nuevo. Siempre va al final del camino: meterlo en medio
//        cambiaría lo que ve quien ya va por ese número.
// @route POST /api/admin/days
const createDay = asyncHandler(async (req, res) => {
  const ultimo = await DailyEntry.findOne().sort({ dayNumber: -1 }).select("dayNumber");
  const n = (ultimo?.dayNumber || 0) + 1;

  const { dia, errores, sinIngles } = normalizar(req.body, n);
  exigirValido(res, errores);
  const docs = aDocumentos(dia);

  const devotional = await Devotional.create(docs.devotional);
  try {
    const entry = await DailyEntry.create({
      ...docs.entry,
      reflection: { ...docs.entry.reflection, devotional: devotional._id },
    });
    res.status(201).json({ day: aDia(entry, devotional), sinIngles });
  } catch (err) {
    // Dos altas a la vez: el índice único de dayNumber rechaza la segunda.
    // Deshacemos su Lección para no dejarla huérfana.
    await Devotional.deleteOne({ _id: devotional._id });
    if (err.code === 11000) {
      res.status(409);
      throw new Error("Se creó otro día a la vez. Recarga y vuelve a intentarlo.");
    }
    throw err;
  }
});

module.exports = {
  requestAdminCode,
  verifyAdminCode,
  adminMe,
  listDays,
  getDay,
  updateDay,
  createDay,
};
