const DailyEntry = require("../model/DailyEntryModel");
const Progress = require("../model/ProgressModel");
const { dayKey } = require("./streak");

// El camino NO va por calendario. El contenido está numerado (Día 1, Día 2…)
// y cada persona lo recorre desde su propio Día 1: quien se registra el 5 de
// febrero empieza igual que quien se registró el 1 de enero.
//
// El camino avanza un día cada vez que la persona ABRE la app, no cada 24h.
// Si deja de entrar una semana, al volver retoma donde lo dejó: no pierde
// contenido. La racha, en cambio, sí es de calendario (ver `streak.js`) —
// son dos ejes distintos y a propósito.

// Último día de contenido sembrado (0 si la base está vacía).
async function ultimoDiaDisponible() {
  const last = await DailyEntry.findOne()
    .sort({ dayNumber: -1 })
    .select("dayNumber")
    .lean();
  return last ? last.dayNumber : 0;
}

// Último día del camino que esta persona ha visto (0 si aún no ha entrado).
async function diaAlcanzado(userId) {
  const last = await Progress.findOne({ user: userId })
    .sort({ dayNumber: -1 })
    .select("dayNumber")
    .lean();
  return last ? last.dayNumber : 0;
}

// El día que le toca en su próxima visita. Topado al contenido disponible:
// si se acabara, se queda en el último y retoma en cuanto se siembren más
// días — nunca salta los que no llegó a ver.
async function siguienteDia(userId) {
  const disponible = await ultimoDiaDisponible();
  if (!disponible) return 1;
  return Math.min((await diaAlcanzado(userId)) + 1, disponible);
}

// Progreso de hoy (fecha de calendario), creándolo en la primera visita del
// día. Es aquí donde el camino avanza: el `dayNumber` se fija una sola vez y
// no cambia aunque la persona vuelva a abrir la app más tarde el mismo día.
async function progressForToday(userId) {
  const day = dayKey();

  let progress = await Progress.findOne({ user: userId, day });
  if (progress) {
    // Ya existía (p. ej. la creó `updateStation`): solo marcamos la visita.
    if (progress.visited) return { progress, day, primeraVisita: false };
    progress.visited = true;
    await progress.save();
    return { progress, day, primeraVisita: true };
  }

  try {
    progress = await Progress.create({
      user: userId,
      day,
      dayNumber: await siguienteDia(userId),
      visited: true,
    });
    return { progress, day, primeraVisita: true };
  } catch (err) {
    // Dos peticiones a la vez en la primera carga del día: el índice único
    // (user, day) rechaza la segunda. Nos quedamos con la que sí entró.
    if (err.code !== 11000) throw err;
    progress = await Progress.findOne({ user: userId, day });
    return { progress, day, primeraVisita: false };
  }
}

// Dónde está la persona dentro del camino, para que la app sepa si hoy es un
// día normal, el último día sembrado o una repetición.
//
//   completed  -> hoy le tocó el último día que existe.
//   repeating  -> además ya lo había visto otro día: se acabó el contenido y
//                 `siguienteDia` la dejó topada aquí. Es el caso en el que la
//                 app debería decir algo ("completaste el camino") en vez de
//                 volver a mostrar lo mismo en silencio.
async function journeyState(userId, dayNumber, day) {
  const totalDays = await ultimoDiaDisponible();
  const completed = totalDays > 0 && dayNumber >= totalDays;

  const repeating =
    completed &&
    (await Progress.countDocuments({
      user: userId,
      dayNumber,
      day: { $ne: day },
    })) > 0;

  return { totalDays, completed, repeating };
}

// La entrada del camino para un número de día. Si ese día aún no está
// sembrado, devuelve el último disponible para que la app nunca quede vacía.
async function entryForDay(dayNumber, { populate = false } = {}) {
  const buscar = (filtro, orden) => {
    const q = DailyEntry.findOne(filtro);
    if (orden) q.sort(orden);
    if (populate) q.populate("reflection.devotional");
    return q;
  };
  return (
    (await buscar({ dayNumber })) || (await buscar({}, { dayNumber: -1 }))
  );
}

module.exports = {
  ultimoDiaDisponible,
  diaAlcanzado,
  siguienteDia,
  journeyState,
  progressForToday,
  entryForDay,
};
