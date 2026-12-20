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

    // "admin" puede editar el contenido desde el panel web (/admin). Solo se
    // asigna con `scripts/hacer-admin.js`: `updateMe` no lo acepta, así que
    // nadie puede dárselo desde la app.
    role: { type: String, enum: ["user", "admin"], default: "user" },

    // Idioma preferido de la app (afecta qué campo localizado se muestra).
    locale: { type: String, enum: ["es", "en"], default: "es" },

    // Zona horaria IANA del último aparato que se registró, ej.
    // "America/Mexico_City". Es lo que hace que el recordatorio suene a las
    // 6:30 de SU mañana y no de la del servidor. Vacío = se usa APP_TZ.
    timezone: { type: String, default: "", trim: true },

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
      // Hora del recordatorio diario, en formato HH:MM de 24h y hora local de
      // la persona. Se normaliza al guardar ("6:30" -> "06:30") porque el
      // barrido compara la cadena contra la hora local del aparato.
      reminderTime: { type: String, default: "06:30" },
      // Permite apagar el recordatorio sin perder la hora elegida.
      reminderEnabled: { type: Boolean, default: true },
    },

    // Estado del envío de push. `lastReminderOn` es la fecha local (YYYY-MM-DD)
    // del recordatorio ya enviado: es lo que impide que el barrido, que corre
    // cada pocos minutos, mande el mismo aviso dos veces.
    push: {
      lastReminderOn: { type: String, default: null },
      lastReminderAt: { type: Date, default: null },
    },

    // Suscripción (App Store / Google Play, vía RevenueCat). `plan` es lo que
    // la app usa para abrir o cerrar funciones; solo lo cambia el backend tras
    // preguntarle a RevenueCat, nunca la app. Ver services/billing.js.
    billing: {
      plan: { type: String, enum: ["free", "basic", "pro"], default: "free" },
      status: { type: String, default: null }, // trial | active | expired
      store: { type: String, default: null }, // app_store | play_store
      productId: { type: String, default: null },
      expiresAt: { type: Date, default: null },
      // false si canceló la renovación (sigue con acceso hasta expiresAt).
      willRenew: { type: Boolean, default: null },
      // expiresAt de la prueba a la que ya se le mandó "mañana se cobra",
      // para no repetir el aviso.
      trialReminderFor: { type: Date, default: null },
    },

    // Acceso gratis sin suscripción: FREE_DAYS días DISTINTOS de abrir la app
    // (no de calendario: quien se registra y vuelve a la semana no los pierde).
    // Después, sin plan, la app queda bloqueada. Ver services/access.js.
    access: {
      daysUsed: { type: Number, default: 0 },
      lastOpenDay: { type: String, default: null }, // YYYY-MM-DD local
      // Cuándo vio el pop-up "Comienza gratis" (sale una sola vez).
      introSeenAt: { type: Date, default: null },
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
