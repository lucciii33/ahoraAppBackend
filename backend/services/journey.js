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
//
// Al terminar el último día, el camino VUELVE a empezar por el Día 1 y sigue
// avanzando: nadie se queda parado esperando contenido nuevo. Cuando se
// añaden días (panel de admin), quien ya había terminado salta a ellos en su
// siguiente visita, y después sigue repitiendo.

// Último día de contenido sembrado (0 si la base está vacía).
async function ultimoDiaDisponible() {
  const last = await DailyEntry.findOne()
    .sort({ dayNumber: -1 })
    .select("dayNumber")
    .lean();
  return last ? last.dayNumber : 0;
}

// Día más alto que esta persona ha visto nunca (0 si aún no ha entrado).
// Decide qué devocionales tiene desbloqueados en la biblioteca.
async function diaAlcanzado(userId) {
  const last = await Progress.findOne({ user: userId })
    .sort({ dayNumber: -1 })
    .select("dayNumber")
    .lean();
  return last ? last.dayNumber : 0;
}

// Día que le tocó en su visita más reciente (0 si aún no ha entrado). Al
// repetir el camino no coincide con `diaAlcanzado`: puede ir por el Día 3
// habiendo llegado ya al 35.
async function diaMasReciente(userId) {
  const last = await Progress.findOne({ user: userId })
    .sort({ day: -1 })
    .select("dayNumber")
    .lean();
  return last ? last.dayNumber : 0;
}

// El día que le toca en su próxima visita:
//   · si aún hay días que nunca ha visto, el siguiente de ellos (el camino
//     normal, y también los días nuevos que se añadan cuando ya terminó);
//   · si ya los vio todos, el siguiente al de su última visita, volviendo al
//     Día 1 después del último.
async function siguienteDia(userId) {
  const disponible = await ultimoDiaDisponible();
  if (!disponible) return 1;

  const alcanzado = await diaAlcanzado(userId);
  if (alcanzado < disponible) return alcanzado + 1;

  return ((await diaMasReciente(userId)) % disponible) + 1;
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

// Dónde está la persona dentro del camino (informativo; la app no necesita
// hacer nada especial: al terminar, el camino vuelve a empezar solo).
//
//   completed  -> hoy le tocó el último día que existe.
//   repeating  -> el día de hoy ya lo había visto otra fecha: va por una
//                 vuelta repetida del camino.
async function journeyState(userId, dayNumber, day) {
  const totalDays = await ultimoDiaDisponible();
  const completed = totalDays > 0 && dayNumber >= totalDays;

  const repeating =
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
  diaMasReciente,
  siguienteDia,
  journeyState,
  progressForToday,
  entryForDay,
};
