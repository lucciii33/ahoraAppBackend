const asyncHandler = require("express-async-handler");
const Notification = require("../model/NotificationModel");

// @desc  Avisos del usuario (incluye los globales).
// @route GET /api/notifications
// @access Private
const listNotifications = asyncHandler(async (req, res) => {
  const items = await Notification.find({
    $or: [{ user: req.user._id }, { user: null }],
  })
    .sort({ createdAt: -1 })
    .limit(50);
  res.status(200).json(items);
});

// @desc  Marcar un aviso como leído.
// @route PUT /api/notifications/:id/read
// @access Private
const markRead = asyncHandler(async (req, res) => {
  const n = await Notification.findOne({
    _id: req.params.id,
    $or: [{ user: req.user._id }, { user: null }],
  });
  if (!n) {
    res.status(404);
    throw new Error("Aviso no encontrado.");
  }
  n.read = true;
  await n.save();
  res.status(200).json(n);
});

module.exports = { listNotifications, markRead };
