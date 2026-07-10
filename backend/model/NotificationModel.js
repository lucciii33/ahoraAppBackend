const mongoose = require("mongoose");
const { localized } = require("./localized");

// Avisos ("La voz de AHORA"). Pueden ser globales (user: null) o dirigidos a
// un usuario concreto.
const notificationSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    icon: { type: String, default: "sun" }, // nombre de icono del set de UI
    tint: {
      type: String,
      enum: ["gold", "sky", "rose", "earth", "leaf"],
      default: "sky",
    },
    title: localized(),
    body: localized(),
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Notification", notificationSchema);
