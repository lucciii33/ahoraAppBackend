const asyncHandler = require("express-async-handler");
const DailyEntry = require("../model/DailyEntryModel");
const Progress = require("../model/ProgressModel");
const { dayKey, recomputeStreak, weekSeries } = require("../services/streak");

const STATIONS = ["oracion", "reflexion", "practica", "tarea", "recordatorio"];

// Devuelve la entrada del día (o la más reciente disponible como fallback).
async function resolveEntry() {
  const today = dayKey();
  let entry = await DailyEntry.findOne({ day: today }).populate(
    "reflection.devotional"
  );
  if (!entry) {
    entry = await DailyEntry.findOne()
      .sort({ day: -1 })
      .populate("reflection.devotional");
  }
  return entry;
}

// @desc  "El camino de hoy": contenido del día + progreso del usuario.
// @route GET /api/daily/today
// @access Private
const getToday = asyncHandler(async (req, res) => {
  const entry = await resolveEntry();
  const day = dayKey();

  // Abrir la app ya marca el día en el tracker semanal. Solo recalculamos la
  // racha la primera vez del día; las siguientes cargas no escriben nada.
  let progress = await Progress.findOne({ user: req.user._id, day });
  let firstVisitToday = false;
  if (!progress) {
    progress = await Progress.create({ user: req.user._id, day, visited: true });
    firstVisitToday = true;
  } else if (!progress.visited) {
    progress.visited = true;
    await progress.save();
    firstVisitToday = true;
  }
  if (firstVisitToday) await recomputeStreak(req.user);

  res.status(200).json({ day, entry, progress });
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
  const day = dayKey();

  const progress =
    (await Progress.findOne({ user: req.user._id, day })) ||
    (await Progress.create({ user: req.user._id, day }));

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
