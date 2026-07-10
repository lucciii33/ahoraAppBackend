const express = require("express");
const router = express.Router();
const {
  listDevotionals,
  recentDevotionals,
  getDevotional,
} = require("../controllers/devotionalController");
const { protect } = require("../middleware/authMiddleware");

router.get("/", protect, listDevotionals);
router.get("/recent", protect, recentDevotionals);
router.get("/:id", protect, getDevotional);

module.exports = router;
