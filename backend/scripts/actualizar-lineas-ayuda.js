// Regenera backend/data/lineas-ayuda.json, los datos de ayuda en crisis para
// TODOS los países, sin escribir números a mano:
//
//   · emergencias: el número de emergencias de cada país (ISO 3166, ej. IT ->
//     112, VE -> 911, JP -> 119). Fuente: la base de datos de números de
//     emergencia de Android (AOSP, Apache 2.0), la que usan los teléfonos
//     para reconocerlos.
//   · findahelpline: los países que cubre findahelpline.com (directorio
//     internacional de líneas de ayuda verificadas, de Throughline). Para
//     esos, la app enlaza a la página de su país; para el resto, a la portada.
//
// Las líneas especializadas de los mercados principales (988 en EE. UU.,
// 1411 en Portugal…) NO salen de aquí: están verificadas a mano en
// services/crisis.js.
//
// Uso (cuando quieras refrescar los datos, p. ej. cada pocos meses):
//   npm run actualizar-lineas-ayuda
require("colors");
const fs = require("node:fs");
const path = require("node:path");

const AOSP_URL =
  "https://android.googlesource.com/platform/packages/services/Telephony/+/refs/heads/main/ecc/input/eccdata.txt?format=TEXT";
const FAH_URL = "https://findahelpline.com/server-sitemap.xml";
const DESTINO = path.join(__dirname, "..", "data", "lineas-ayuda.json");

// El número que se muestra en una crisis: el general de emergencias (el que
// atiende policía, ambulancia y bomberos, ej. 112); si el país no tiene uno
// general, el de ambulancia (ej. 119 en Japón, 192 en Brasil); y si no, el de
// reserva que da Android.
function numeroDeEmergencias(eccs, reserva) {
  const general = eccs.find(
    (e) => e.tipos.includes("POLICE") && e.tipos.includes("AMBULANCE") && e.tipos.includes("FIRE")
  );
  if (general) return general.numero;
  const ambulancia = eccs.find((e) => e.tipos.includes("AMBULANCE"));
  if (ambulancia) return ambulancia.numero;
  return reserva || null;
}

// El archivo de AOSP es texto de protobuf: un bloque `countries { … }` por país.
function leerAosp(texto) {
  const emergencias = {};
  for (const bloque of texto.split(/\ncountries \{/).slice(1)) {
    const iso = (bloque.match(/iso_code: "([A-Z]{2})"/) || [])[1];
    if (!iso) continue;
    const eccs = [...bloque.matchAll(/eccs \{([\s\S]*?)\n {2}\}/g)].map((m) => ({
      numero: (m[1].match(/phone_number: "([^"]+)"/) || [])[1],
      tipos: [...m[1].matchAll(/types: (\w+)/g)].map((t) => t[1]),
    }));
    const reserva = (bloque.match(/ecc_fallback: "([^"]+)"/) || [])[1];
    const numero = numeroDeEmergencias(eccs.filter((e) => e.numero), reserva);
    if (numero) emergencias[iso] = numero;
  }
  return emergencias;
}

// La "sitemap" de findahelpline es una página con un enlace por país
// (`/countries/it`). Solo códigos de 2 letras (se ignoran gb-eng, gb-sct…).
function leerFindahelpline(html) {
  const codigos = [...html.matchAll(/countries\/([a-z]{2})"/g)].map((m) => m[1].toUpperCase());
  return [...new Set(codigos)].sort();
}

async function descargar(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const aosp = Buffer.from(await descargar(AOSP_URL), "base64").toString("utf8");
  const emergencias = leerAosp(aosp);
  const findahelpline = leerFindahelpline(await descargar(FAH_URL));

  // Si una fuente cambió de formato y vino casi vacía, no machacamos los
  // datos buenos que ya hay.
  if (Object.keys(emergencias).length < 150) {
    throw new Error(`AOSP solo dio ${Object.keys(emergencias).length} países: ¿cambió el formato?`);
  }
  if (findahelpline.length < 100) {
    throw new Error(`findahelpline solo dio ${findahelpline.length} países: ¿cambió la página?`);
  }

  const datos = {
    _fuentes: {
      emergencias: `Android (AOSP) eccdata, Apache 2.0: ${AOSP_URL.split("?")[0]}`,
      findahelpline: "https://findahelpline.com (Throughline)",
    },
    actualizado: new Date().toISOString().slice(0, 10),
    emergencias,
    findahelpline,
  };
  fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
  fs.writeFileSync(DESTINO, JSON.stringify(datos, null, 2) + "\n");
  console.log(
    `Listo: ${Object.keys(emergencias).length} países con número de emergencias, ` +
      `${findahelpline.length} en findahelpline -> ${path.relative(process.cwd(), DESTINO)}`.green
  );
}

main().catch((e) => {
  console.error(e.message.red);
  process.exit(1);
});
