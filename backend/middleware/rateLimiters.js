const rateLimit = require("express-rate-limit");

// Pedir / reenviar código OTP. Ventana amplia para no bloquear reintentos legítimos.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Demasiados intentos. Prueba de nuevo en 15 minutos." },
});

// Verificación del código: algo más estricta.
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Demasiados intentos. Prueba de nuevo en 15 minutos." },
});

// Límite general para el resto de la API.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Demasiadas solicitudes. Baja el ritmo." },
});

module.exports = { authLimiter, otpVerifyLimiter, apiLimiter };
