// Campo de texto localizado. Toda cadena visible en la app se guarda en
// español e inglés; el cliente elige según el idioma del usuario.
//   ej: quote: localized()  ->  { es: "…", en: "…" }
const localized = (opts = {}) => ({
  es: { type: String, default: "", ...opts },
  en: { type: String, default: "", ...opts },
});

module.exports = { localized };
