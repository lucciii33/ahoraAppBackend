const asyncHandler = require("express-async-handler");
const Devotional = require("../model/DevotionalModel");

// @desc  Biblioteca de devocionales con paginación (6 por página por defecto).
// @route GET /api/devotionals?page=1&limit=6
// @access Private
const listDevotionals = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 6));

  const [items, total] = await Promise.all([
    Devotional.find()
      .sort({ order: -1, date: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Devotional.countDocuments(),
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
  const items = await Devotional.find().sort({ order: -1, date: -1 }).limit(limit);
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
  res.status(200).json(item);
});

module.exports = { listDevotionals, recentDevotionals, getDevotional };
