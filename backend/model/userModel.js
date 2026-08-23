const mongoose = require("mongoose");

const userSchema = mongoose.Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: false, default: "" },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    // Fecha de nacimiento, no la edad: un número se queda viejo solo. La edad
    // se calcula cuando hace falta (`edadDe` en el controlador). Opcional.
    birthDate: { type: Date, default: null },

    // País declarado en el onboarding. Texto libre, opcional.
    country: { type: String, default: "", trim: true },

    // Idioma preferido de la app (afecta qué campo localizado se muestra).
    locale: { type: String, enum: ["es", "en"], default: "es" },

    // Proveedor de autenticación. Hoy solo OTP por email; "google"/"apple"
    // quedan listos para cuando se habilite SSO.
    authProvider: {
      type: String,
      enum: ["otp", "google", "apple"],
      default: "otp",
    },
    googleId: { type: String, index: true, sparse: true },
    appleId: { type: String, index: true, sparse: true },

    // Preferencias recogidas en el onboarding.
    onboarding: {
      completed: { type: Boolean, default: false },
      entregar: { type: [String], default: [] }, // lo que "entrega": ansiedad, miedo…
      reminderTime: { type: String, default: "6:30" },
    },

    // Racha / progreso agregado (se recalcula desde Progress).
    streak: {
      current: { type: Number, default: 0 },
      longest: { type: Number, default: 0 },
      lastActiveDate: { type: String, default: null }, // YYYY-MM-DD
      totalPrayers: { type: Number, default: 0 },
      totalTasks: { type: Number, default: 0 },
    },

    // Código de acceso de un solo uso (OTP). Guardado hasheado. Se oculta al
    // cliente excluyendo `loginCode` en las consultas (ver authMiddleware y
    // publicUser); no se usa `select:false` por campo para evitar colisiones
    // de proyección con `.select("-loginCode")`.
    loginCode: {
      hash: { type: String },
      expiresAt: { type: Date },
      attempts: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
