// Copia de seguridad del contenido: lee el camino entero de la base y lo
// escribe en un JSON, un bloque por día con su número fijo.
//
// Desde que la clienta edita en el panel, la base es la fuente de verdad y
// `seed/content.json` se va quedando atrás. Este archivo es la copia al día,
// y sirve también de semilla:  npm run seed -- --from <archivo>
//
// Uso:
//   npm run export-content                    -> backend/seed/exports/contenido-AAAA-MM-DD.json
//   npm run export-content -- otra/ruta.json
require("dotenv").config();
require("colors");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const { todosLosDias } = require("../services/content");

const DIR_EXPORTS = path.join(__dirname, "..", "seed", "exports");

// Escribe la exportación y devuelve { ruta, dias }. Necesita la conexión a
// Mongo ya abierta (la usa también el seed antes de borrar).
async function exportar(ruta) {
  const dias = await todosLosDias();
  const hoy = new Date().toISOString().slice(0, 10);
  const destino = ruta
    ? path.resolve(ruta)
    : path.join(DIR_EXPORTS, `contenido-${hoy}.json`);

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(
    destino,
    JSON.stringify({ exportedAt: new Date().toISOString(), days: dias }, null, 2) + "\n"
  );
  return { ruta: destino, dias: dias.length };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URL);
  const { ruta, dias } = await exportar(process.argv[2]);
  console.log(`Exportados ${dias} días a ${path.relative(process.cwd(), ruta)}`.green);
  await mongoose.connection.close();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { exportar, DIR_EXPORTS };
