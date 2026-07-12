// Carga el contenido de /corpus y ofrece búsqueda sencilla (por palabra clave,
// sin acentos). Para el MVP alcanza; luego se puede cambiar por búsqueda
// semántica (embeddings) sin tocar las tools.
const fs = require("node:fs");
const path = require("node:path");

const CORPUS = path.join(__dirname, "corpus");

// "Ánimo" -> "animo": quita acentos y pasa a minúsculas para comparar.
const norm = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ── Biblia (un JSON de versículos) ───────────────────────────────
let biblia = [];
try {
  biblia = JSON.parse(fs.readFileSync(path.join(CORPUS, "biblia.json"), "utf8"));
} catch {
  biblia = [];
}

function buscarBiblia(consulta, limite = 5) {
  const q = norm((consulta || "").trim());
  // Query vacío o demasiado corto: no devolvemos nada (evita "match con todo").
  if (q.length < 2) return [];
  // Primero intento por referencia ("Juan 3:16"); si no, por el texto.
  const porRef = biblia.filter((v) => norm(v.ref).includes(q));
  const base = porRef.length
    ? porRef
    : biblia.filter((v) => norm(v.texto).includes(q));
  return base.slice(0, limite).map((v) => `${v.ref} — ${v.texto}`);
}

// ── Carpetas de texto (psicología, budismo) ──────────────────────
function cargarCarpeta(sub) {
  const dir = path.join(CORPUS, sub);
  const chunks = [];
  let files = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  for (const f of files) {
    if (!/\.(md|txt)$/i.test(f)) continue;
    const contenido = fs.readFileSync(path.join(dir, f), "utf8");
    for (const seccion of trocear(contenido)) {
      // Quita los "#" de los títulos markdown para que el texto se lea limpio,
      // pero la palabra del título sí queda dentro del trozo (buscable).
      const t = seccion.replace(/^#{1,6}\s*/gm, "").trim();
      if (t.length > 15) chunks.push({ fuente: f, texto: t });
    }
  }
  return chunks;
}

// Trocea un documento en secciones. Si tiene títulos markdown (# ...), cada
// sección es el título + su contenido hasta el siguiente título (así la
// palabra clave del título viaja junto a su texto). Si no hay títulos, trocea
// por párrafos (líneas en blanco).
function trocear(texto) {
  const lineas = texto.split(/\r?\n/);
  const esTitulo = (l) => /^#{1,6}\s/.test(l);
  if (!lineas.some(esTitulo)) {
    return texto.split(/\n\s*\n/);
  }
  const secciones = [];
  let actual = [];
  for (const l of lineas) {
    if (esTitulo(l) && actual.length) {
      secciones.push(actual.join("\n"));
      actual = [];
    }
    actual.push(l);
  }
  if (actual.length) secciones.push(actual.join("\n"));
  return secciones;
}

const psicologia = cargarCarpeta("psicologia");
const budismo = cargarCarpeta("budismo");

function buscarChunks(chunks, consulta, limite = 4) {
  const q = norm((consulta || "").trim());
  if (q.length < 2) return [];
  const palabras = q
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const puntuar = (c) => {
    const t = norm(c.texto);
    return palabras.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
  };
  return chunks
    .map((c) => ({ c, s: puntuar(c) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limite)
    .map((x) => `(${x.c.fuente}) ${x.c.texto}`);
}

const buscarPsicologia = (q, l) => buscarChunks(psicologia, q, l);
const buscarBudismo = (q, l) => buscarChunks(budismo, q, l);

// Cuántos documentos cargó cada fuente (para el health check).
const stats = () => ({
  biblia: biblia.length,
  psicologia: psicologia.length,
  budismo: budismo.length,
});

module.exports = { buscarBiblia, buscarPsicologia, buscarBudismo, stats };
