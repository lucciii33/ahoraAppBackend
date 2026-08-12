const mongoose = require("mongoose");

// Progreso del usuario en el camino de un día concreto. Una fila por
// (usuario, día). Es la fuente de verdad para la racha.
const progressSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    day: { type: String, required: true, index: true }, // YYYY-MM-DD

    // Qué día del camino le tocó a esta persona en esta fecha. Se fija en la
    // primera visita del día y ya no cambia. Dos ejes distintos: `day` es el
    // calendario (racha), `dayNumber` es el avance por el contenido.
    dayNumber: { type: Number, default: 1, index: true },

    stations: {
      oracion: { type: Boolean, default: false },
      reflexion: { type: Boolean, default: false },
      practica: { type: Boolean, default: false },
      tarea: { type: Boolean, default: false },
      recordatorio: { type: Boolean, default: false },
    },

    // El usuario abrió la app este día. Cuenta para el tracker semanal aunque
    // no complete ninguna estación. Va aparte de `stations` para no falsear los
    // totales de oraciones y tareas.
    visited: { type: Boolean, default: false },

    // Texto que el usuario escribe en la estación "Tarea del día".
    taskText: { type: String, default: "" },
  },
  { timestamps: true }
);

progressSchema.index({ user: 1, day: 1 }, { unique: true });

module.exports = mongoose.model("Progress", progressSchema);
