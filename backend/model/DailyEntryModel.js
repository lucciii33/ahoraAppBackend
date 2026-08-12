const mongoose = require("mongoose");
const { localized } = require("./localized");

// "El camino de hoy" — las 5 estaciones del día que se recorren en Home:
// Oración de la mañana → Reflexión → Práctica → Tarea → Recordatorio de la noche.
const dailyEntrySchema = mongoose.Schema(
  {
    // Número de día del camino (1, 2, 3…), NO una fecha: el contenido es el
    // mismo para todos y cada persona lo recorre a su ritmo desde su Día 1.
    // Ver `services/journey.js`.
    dayNumber: { type: Number, required: true, unique: true, index: true },

    morningPrayer: localized(), // Oración de la mañana

    // La reflexión enlaza al devocional que se lee en "Lección".
    reflection: {
      devotional: { type: mongoose.Schema.Types.ObjectId, ref: "Devotional" },
      summary: localized(), // resumen mostrado en la estación
    },

    practice: {
      title: localized(),
      text: localized(),
      question: localized(), // "¿Cómo vería Jesús esta situación?"
    },

    task: {
      title: localized(),
      prompt: localized(), // consigna de escritura
    },

    nightReminder: {
      title: localized(),
      text: localized(), // cita para descansar
    },

    // Oración de la noche (sección "🌙 NOCHE — Oraciones de la noche" del PDF).
    nightPrayer: localized(),
  },
  { timestamps: true }
);

module.exports = mongoose.model("DailyEntry", dailyEntrySchema);
