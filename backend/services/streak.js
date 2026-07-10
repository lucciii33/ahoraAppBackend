const Progress = require("../model/ProgressModel");

// Devuelve la clave YYYY-MM-DD de una fecha (hora local del servidor).
function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

// Un día "cuenta" para la racha si se completó al menos una estación.
function dayCounts(progress) {
  if (!progress) return false;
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
  let cursor = new Date();
  if (!done.has(dayKey(cursor))) cursor = addDays(cursor, -1); // permite mirar hasta ayer
  while (done.has(dayKey(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  // Racha más larga histórica.
  const sortedKeys = [...done].sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const k of sortedKeys) {
    if (prev && dayKey(addDays(new Date(prev), 1)) === k) run += 1;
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

// Serie de los últimos 7 días (lun→dom de la semana actual) con su estado.
async function weekSeries(user) {
  const labels = ["L", "M", "M", "J", "V", "S", "D"];
  const today = new Date();
  const dow = (today.getDay() + 6) % 7; // 0 = lunes
  const monday = addDays(today, -dow);

  const keys = labels.map((_, i) => dayKey(addDays(monday, i)));
  const rows = await Progress.find({ user: user._id, day: { $in: keys } });
  const doneByDay = new Map(rows.map((r) => [r.day, dayCounts(r)]));
  const todayKey = dayKey(today);

  return labels.map((d, i) => ({
    d,
    day: keys[i],
    done: !!doneByDay.get(keys[i]),
    today: keys[i] === todayKey,
  }));
}

module.exports = { dayKey, recomputeStreak, weekSeries, dayCounts };
