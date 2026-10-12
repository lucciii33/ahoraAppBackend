const mongoose = require("mongoose");

// Un teléfono registrado para recibir push. Una persona puede tener varios
// (el móvil, la tablet) y un mismo aparato puede cambiar de dueño: por eso la
// clave única es el `token` de FCM, no el usuario.
//
// La zona horaria vive aquí y no solo en el usuario porque es del aparato:
// quien viaja cambia de zona, y el recordatorio tiene que sonar a las 6:30 de
// donde está. El registro se refresca en cada arranque de la app, así que la
// zona se mantiene al día sola.
const deviceSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Token de registro de FCM. Único: si el mismo token reaparece con otra
    // cuenta (cambio de sesión en el aparato), se reasigna en vez de duplicar.
    token: { type: String, required: true, unique: true, index: true },

    platform: { type: String, enum: ["ios", "android"], required: true },

    // Zona IANA declarada por el aparato, ej. "America/Mexico_City".
    timezone: { type: String, default: "" },

    // Idioma del aparato en el último registro; decide en qué idioma sale el
    // push si el perfil aún no dice otra cosa.
    locale: { type: String, enum: ["es", "en"], default: "es" },

    // Último registro visto. Sirve para limpiar aparatos que ya no vuelven.
    lastSeenAt: { type: Date, default: Date.now },

    // Cuando FCM contesta que el token ya no existe (app desinstalada) lo
    // marcamos en vez de borrarlo, para no perder el rastro de un vistazo.
    disabledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// El barrido de recordatorios pregunta justo por esto: aparatos vivos.
deviceSchema.index({ user: 1, disabledAt: 1 });

module.exports = mongoose.model("Device", deviceSchema);
