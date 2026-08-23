const asyncHandler = require("express-async-handler");
const { recomputeStreak, weekSeries } = require("../services/streak");
const {
  progressForToday,
  entryForDay,
  journeyState,
} = require("../services/journey");

const STATIONS = ["oracion", "reflexion", "practica", "tarea", "recordatorio"];

// @desc  "El camino de hoy": contenido del día + progreso del usuario.
// @route GET /api/daily/today
// @access Private
const getToday = asyncHandler(async (req, res) => {
  // Abrir la app marca el día en el tracker semanal y hace avanzar el camino.
  // Ambas cosas solo la primera vez del día; las siguientes cargas no escriben.
  const { progress, day, primeraVisita } = await progressForToday(req.user._id);
  const entry = await entryForDay(progress.dayNumber, { populate: true });

  if (primeraVisita) await recomputeStreak(req.user);

  // `journey.repeating` avisa a la app que se acabó el contenido y hoy se está
  // repitiendo el último día, para que lo diga en vez de disimularlo.
  const journey = await journeyState(req.user._id, progress.dayNumber, day);

  res
    .status(200)
    .json({ day, dayNumber: progress.dayNumber, journey, entry, progress });
});

// @desc  Marcar una estación (o guardar el texto de la tarea).
// @route PUT /api/daily/today/station
// @body  { station, done?, taskText? }
// @access Private
const updateStation = asyncHandler(async (req, res) => {
  const { station, done, taskText } = req.body;
  if (station && !STATIONS.includes(station)) {
    res.status(400);
    throw new Error("Estación inválida.");
  }

  // Si marca una estación es que abrió la app, así que pasa por el mismo
  // camino que `getToday` — y el día del camino queda fijado igual.
  const { progress } = await progressForToday(req.user._id);

  if (station) progress.stations[station] = done !== false;
  if (typeof taskText === "string") progress.taskText = taskText;
  await progress.save();

  const streak = await recomputeStreak(req.user);
  res.status(200).json({ progress, streak });
});

// @desc  Racha + resumen del camino (anillo, semana, totales).
// @route GET /api/daily/streak
// @access Private
const getStreak = asyncHandler(async (req, res) => {
  const streak = await recomputeStreak(req.user);
  const week = await weekSeries(req.user);
  res.status(200).json({ streak, week });
});

module.exports = { getToday, updateStation, getStreak };
