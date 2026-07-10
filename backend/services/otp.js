const crypto = require("crypto");

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const MAX_ATTEMPTS = 5;

// Código numérico de 6 dígitos.
function generateCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

// Hash estable (sha256) — suficiente para un secreto efímero de 6 dígitos.
function hashCode(code) {
  return crypto
    .createHash("sha256")
    .update(String(code) + (process.env.JWT_SECRET_NODE || ""))
    .digest("hex");
}

function isExpired(expiresAt) {
  return !expiresAt || Date.now() > new Date(expiresAt).getTime();
}

module.exports = { generateCode, hashCode, isExpired, CODE_TTL_MS, MAX_ATTEMPTS };
