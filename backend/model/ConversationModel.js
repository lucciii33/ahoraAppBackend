const mongoose = require("mongoose");

const messageSchema = mongoose.Schema(
  {
    // "user" = la persona · "companion" = el Compañero (Jesús).
    role: { type: String, enum: ["user", "companion"], required: true },
    text: { type: String, required: true },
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
