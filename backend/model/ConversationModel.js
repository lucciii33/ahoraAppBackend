const mongoose = require("mongoose");

const messageSchema = mongoose.Schema(
  {
    // "user" = la persona · "companion" = el Compañero (Jesús).
    role: { type: String, enum: ["user", "companion"], required: true },
    text: { type: String, required: true },
    // Líneas de ayuda que se mostraron con esta respuesta (mensaje de crisis).
    // Se guardan para que la tarjeta siga ahí al reabrir la conversación.
    help: {
      type: {
        country: String, // código ISO ("PT") u "OTRO"
        countryName: String,
        lines: [{ _id: false, number: String, display: String, label: String }],
        // Enlace a findahelpline.com con más líneas de su país.
        link: { _id: false, url: String, label: String },
      },
      default: undefined,
    },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Una conversación con el Compañero. La pantalla "Conversaciones" lista las
// últimas por usuario, agrupadas por recencia.
const conversationSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, default: "Nueva conversación" },
    messages: { type: [messageSchema], default: [] },
    lastMessageAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Conversation", conversationSchema);
