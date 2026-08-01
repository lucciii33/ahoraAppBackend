const Progress = require("../model/ProgressModel");

// Zona horaria del producto: el día (y la semana) ruedan a medianoche de AQUÍ,
// no de donde corra el servidor. En Render el contenedor va en UTC, así que sin
// esto el día cambiaba a las 19:00 EST del día anterior.
const APP_TZ = process.env.APP_TZ || "America/New_York";

const KEY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Clave YYYY-MM-DD de un instante, en la zona del producto.
function dayKey(date = new Date()) {
  return KEY_FMT.format(date);
}

// Aritmética sobre la clave, no sobre un Date local. Anclamos a mediodía UTC
// para que ni el horario de verano ni el offset del servidor muevan el día.
function shiftKey(key, n) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Día de la semana de una clave, 0 = lunes.
function weekdayIndex(key) {
  return (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7;
}

// Un día "cuenta" si el usuario abrió la app o completó al menos una estación.
function dayCounts(progress) {
  if (!progress) return false;
  if (progress.visited) return true;
  const s = progress.stations || {};
  return !!(
    s.oracion ||
    s.reflexion ||
    s.practica ||
    s.tarea ||
    s.recordatorio
  );
}

// Recalcula la racha del usuario a partir de sus Progress y actualiza los
// agregados en el documento de usuario.
async function recomputeStreak(user) {
  const rows = await Progress.find({ user: user._id });
  const done = new Set(rows.filter(dayCounts).map((r) => r.day));

  // Racha actual: cuenta hacia atrás desde hoy (o ayer) mientras haya días.
  let current = 0;
  let cursor = dayKey();
  if (!done.has(cursor)) cursor = shiftKey(cursor, -1); // permite mirar hasta ayer
  while (done.has(cursor)) {
    current += 1;
    cursor = shiftKey(cursor, -1);
  }

  // Racha más larga histórica.
  const sortedKeys = [...done].sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const k of sortedKeys) {
    if (prev && shiftKey(prev, 1) === k) run += 1;
    else run = 1;
    if (run > longest) longest = run;
    prev = k;
  }

  const totalPrayers = rows.filter((r) => r.stations?.oracion).length;
  const totalTasks = rows.filter(
    (r) => r.stations?.tarea && (r.taskText || "").trim()
  ).length;

  user.streak = {
    current,
    longest: Math.max(longest, current),
    lastActiveDate: sortedKeys[sortedKeys.length - 1] || null,
    totalPrayers,
    totalTasks,
  };
  await user.save();
  return user.streak;
}

// Serie de la semana actual (lun→dom) con su estado. No hace falta resetear
// nada el domingo: al cambiar de semana las claves son otras, no hay filas para
// ellas y todos los días salen en false por sí solos.
async function weekSeries(user) {
  const labels = ["L", "M", "M", "J", "V", "S", "D"];
  const todayKey = dayKey();
  const monday = shiftKey(todayKey, -weekdayIndex(todayKey));

  const keys = labels.map((_, i) => shiftKey(monday, i));
  const rows = await Progress.find({ user: user._id, day: { $in: keys } });
  const doneByDay = new Map(rows.map((r) => [r.day, dayCounts(r)]));

  return labels.map((d, i) => ({
    d,
    day: keys[i],
    done: !!doneByDay.get(keys[i]),
    today: keys[i] === todayKey,
  }));
}

module.exports = { dayKey, shiftKey, recomputeStreak, weekSeries, dayCounts };
