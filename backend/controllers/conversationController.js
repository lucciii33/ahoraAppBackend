const asyncHandler = require("express-async-handler");
const Conversation = require("../model/ConversationModel");
const companion = require("../services/companion");
const { detectCrisis, classifyCrisis, helpLines } = require("../services/crisis");

// Textos del propio Compañero (no del contenido): van en el idioma de la
// persona. El saludo se guarda ya traducido porque queda en el historial.
const SALUDO = {
  es: "Aquí estoy. Cuéntame qué llevas hoy en el corazón.",
  en: "I'm here. Tell me what you carry in your heart today.",
};
const SIN_TITULO = { es: "Nueva conversación", en: "New conversation" };

const idioma = (user) => (user?.locale === "en" ? "en" : "es");

// ¿Sigue siendo el título por defecto? Se compara con los dos idiomas: la
// persona pudo cambiar de idioma después de crear la conversación.
const sinTitular = (titulo) => Object.values(SIN_TITULO).includes(titulo);

// Título automático a partir del primer mensaje del usuario.
function titleFrom(text, locale = "es") {
  const clean = (text || "").trim().replace(/\s+/g, " ");
  if (!clean) return SIN_TITULO[locale] || SIN_TITULO.es;
  return clean.length > 40 ? clean.slice(0, 40).trim() + "…" : clean;
}

// @desc  Lista de conversaciones del usuario (para "Conversaciones").
// @route GET /api/conversations?limit=20
// @access Private
const listConversations = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const convos = await Conversation.find({ user: req.user._id })
    .sort({ lastMessageAt: -1 })
    .limit(limit)
    .lean();

  const items = convos.map((c) => {
    const last = c.messages[c.messages.length - 1];
    return {
      _id: c._id,
      title: c.title,
      preview: last ? last.text : "",
      lastMessageAt: c.lastMessageAt,
    };
  });
  res.status(200).json(items);
});

// @desc  Una conversación con sus mensajes.
// @route GET /api/conversations/:id
// @access Private
const getConversation = asyncHandler(async (req, res) => {
  const convo = await Conversation.findOne({
    _id: req.params.id,
    user: req.user._id,
  });
  if (!convo) {
    res.status(404);
    throw new Error("Conversación no encontrada.");
  }
  res.status(200).json(convo);
});

// @desc  Crear una conversación nueva (opcionalmente con primer mensaje).
// @route POST /api/conversations
// @body  { text? }
// @access Private
const createConversation = asyncHandler(async (req, res) => {
  const text = (req.body.text || "").trim();
  const locale = idioma(req.user);
  const convo = new Conversation({
    user: req.user._id,
    title: titleFrom(text, locale),
    messages: [{ role: "companion", text: SALUDO[locale] }],
  });
  if (text) {
    convo.messages.push({ role: "user", text });
    const reply = await companion.reply(convo.messages, req.user);
    convo.messages.push({ role: "companion", text: reply });
    convo.lastMessageAt = new Date();
  }
  await convo.save();
  res.status(201).json(convo);
});

// @desc  Enviar un mensaje y recibir la respuesta del Compañero.
// @route POST /api/conversations/:id/messages
// @body  { text }
// @access Private
const sendMessage = asyncHandler(async (req, res) => {
  const text = (req.body.text || "").trim();
  if (!text) {
    res.status(400);
    throw new Error("El mensaje está vacío.");
  }
  const convo = await Conversation.findOne({
    _id: req.params.id,
    user: req.user._id,
  });
  if (!convo) {
    res.status(404);
    throw new Error("Conversación no encontrada.");
  }

  convo.messages.push({ role: "user", text });
  // Si el mensaje expresa riesgo, la respuesta lleva las líneas de ayuda de su
  // país (ver services/crisis.js). El regex decide al instante; si no salta,
  // Claude Haiku lo revisa EN PARALELO con la respuesta del Compañero, así que
  // no añade espera. Basta con que uno de los dos lo marque.
  const porRegex = detectCrisis(text);
  const [reply, porClaude] = await Promise.all([
    companion.reply(convo.messages, req.user, { crisis: porRegex }),
    porRegex ? Promise.resolve(false) : classifyCrisis(text),
  ]);
  const help = porRegex || porClaude ? helpLines(req.user) : null;
  convo.messages.push({ role: "companion", text: reply, ...(help && { help }) });
  convo.lastMessageAt = new Date();
  if (sinTitular(convo.title)) convo.title = titleFrom(text, idioma(req.user));
  await convo.save();

  res.status(200).json({
    conversationId: convo._id,
    title: convo.title,
    reply: { role: "companion", text: reply, ...(help && { help }) },
  });
});

module.exports = {
  listConversations,
  getConversation,
  createConversation,
  sendMessage,
};
