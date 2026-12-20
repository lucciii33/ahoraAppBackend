const express = require("express");
const router = express.Router();
const { open, introSeen, getPlans, getStatus } = require("../controllers/billingController");
const { protect } = require("../middleware/authMiddleware");

router.post("/open", protect, open);
router.post("/intro-seen", protect, introSeen);
router.get("/plans", protect, getPlans);
router.get("/status", protect, getStatus);

module.exports = router;
