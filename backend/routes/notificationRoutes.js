const express = require("express");
const router = express.Router();
const {
  listNotifications,
  markRead,
} = require("../controllers/notificationController");
const { protect } = require("../middleware/authMiddleware");

router.get("/", protect, listNotifications);
router.put("/:id/read", protect, markRead);

module.exports = router;
