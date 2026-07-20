const mongoose = require("mongoose");
const { localized } = require("./localized");

// "El camino de hoy" — las 5 estaciones del día que se recorren en Home:
// Oración de la mañana → Reflexión → Práctica → Tarea → Recordatorio de la noche.
const dailyEntrySchema = mongoose.Schema(
  {
    // Clave del día en formato YYYY-MM-DD (una entrada por día).
    day: { type: String, required: true, unique: true, index: true },
    date: { type: Date, default: Date.now },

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
