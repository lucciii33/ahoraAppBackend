const asyncHandler = require("express-async-handler");
const Devotional = require("../model/DevotionalModel");
const { diaAlcanzado } = require("../services/journey");

// La biblioteca son "recursos anteriores": solo los devocionales de los días
// que la persona ya recorrió. Alguien en su Día 3 no ve el del Día 40.
const yaRecorridos = async (userId) => ({
  dayNumber: { $lte: await diaAlcanzado(userId) },
});

// @desc  Biblioteca de devocionales con paginación (6 por página por defecto).
// @route GET /api/devotionals?page=1&limit=6
// @access Private
const listDevotionals = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 6));
  const filtro = await yaRecorridos(req.user._id);

  const [items, total] = await Promise.all([
    Devotional.find(filtro)
      .sort({ dayNumber: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Devotional.countDocuments(filtro),
  ]);

  res.status(200).json({
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

// @desc  Devocionales recientes (para "recursos anteriores" del Dashboard).
// @route GET /api/devotionals/recent?limit=4
// @access Private
const recentDevotionals = asyncHandler(async (req, res) => {
  const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 4));
  const items = await Devotional.find(await yaRecorridos(req.user._id))
    .sort({ dayNumber: -1 })
    .limit(limit);
  res.status(200).json(items);
});

// @desc  Un devocional por id.
// @route GET /api/devotionals/:id
// @access Private
const getDevotional = asyncHandler(async (req, res) => {
  const item = await Devotional.findById(req.params.id);
  if (!item) {
    res.status(404);
    throw new Error("Devocional no encontrado.");
  }
  // No se puede abrir por id un devocional de un día al que aún no ha llegado.
  if (item.dayNumber > (await diaAlcanzado(req.user._id))) {
    res.status(404);
    throw new Error("Devocional no encontrado.");
  }
  res.status(200).json(item);
});

module.exports = { listDevotionals, recentDevotionals, getDevotional };
