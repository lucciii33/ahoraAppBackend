const mongoose = require("mongoose");
const { localized } = require("./localized");

// Un devocional / reflexión. Alimenta la biblioteca de "Devocionales"
// (con paginación), la lectura larga de "Lección" y los "recursos anteriores"
// del Dashboard.
const devotionalSchema = mongoose.Schema(
  {
    // Orden dentro de la biblioteca (más alto = más reciente).
    order: { type: Number, default: 0, index: true },
    date: { type: Date, default: Date.now }, // día al que corresponde

    quote: localized(), // título/cita destacada
    reference: { type: String, default: "" }, // ej "Romanos 12:2"
    readingMinutes: { type: Number, default: 3 },
    imageUrl: { type: String, default: "" }, // foto real (opcional)

    // Cuerpo de la lectura: párrafos localizados en orden.
    body: { type: [localized()], default: [] },
    closingPrayer: localized(), // cita final en cursiva

    // Práctica del día asociada a la lectura.
    practice: {
      title: localized(),
      text: localized(),
    },

    // Etiqueta para el Dashboard ("Reflexión" | "Práctica" | "Tarea").
    type: {
      type: String,
      enum: ["reflexion", "practica", "tarea"],
      default: "reflexion",
    },
    // Acento visual de la tarjeta en la biblioteca.
    tint: { type: String, enum: ["rose", "sky"], default: "sky" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Devotional", devotionalSchema);
