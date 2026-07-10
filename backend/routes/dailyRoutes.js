const express = require("express");
const router = express.Router();
const {
  getToday,
  updateStation,
  getStreak,
} = require("../controllers/dailyController");
const { protect } = require("../middleware/authMiddleware");

router.get("/today", protect, getToday);
router.put("/today/station", protect, updateStation);
router.get("/streak", protect, getStreak);

module.exports = router;
