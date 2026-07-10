const asyncHandler = require("express-async-handler");
const Conversation = require("../model/ConversationModel");

// Respuestas del Compañero. Por ahora es un repertorio sereno sembrado (como
// el prototipo); más adelante se puede reemplazar por un modelo de lenguaje.
const COMPANION_REPLIES = [
  "Te escucho. Quédate un momento en silencio conmigo y deja que mi paz ordene lo que sientes.",
  "No tienes que entenderlo todo para confiar en Quien te guía. Respira, y entrégame eso que pesa.",
  "Está el momento en sí, y está la forma en que lo revives. Puedes soltar el significado que le has dado.",
  "Aquí estoy, contigo, también en esto. Da un paso pequeño y yo sostengo el resto.",
  "Descansa un poco esa carga. La llevamos juntos, a Mi ritmo, no al del miedo.",
];

function pickReply(text) {
  const i = Math.abs(hash(text)) % COMPANION_REPLIES.length;
  return COMPANION_REPLIES[i];
}
function hash(str = "") {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h << 5) - h + str.charCodeAt(i);
  return h;
}

// Título automático a partir del primer mensaje del usuario.
function titleFrom(text) {
  const clean = (text || "").trim().replace(/\s+/g, " ");
  if (!clean) return "Nueva conversación";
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
  const convo = new Conversation({
    user: req.user._id,
    title: text ? titleFrom(text) : "Nueva conversación",
    messages: [
      {
        role: "companion",
        text: "Aquí estoy. Cuéntame qué llevas hoy en el corazón.",
      },
    ],
  });
  if (text) {
    convo.messages.push({ role: "user", text });
    convo.messages.push({ role: "companion", text: pickReply(text) });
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
  const reply = pickReply(text);
  convo.messages.push({ role: "companion", text: reply });
  convo.lastMessageAt = new Date();
  if (convo.title === "Nueva conversación") convo.title = titleFrom(text);
  await convo.save();

  res.status(200).json({
    conversationId: convo._id,
    title: convo.title,
    reply: { role: "companion", text: reply },
  });
});

module.exports = {
  listConversations,
  getConversation,
  createConversation,
  sendMessage,
};
