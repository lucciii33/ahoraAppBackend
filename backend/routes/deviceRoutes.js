const express = require("express");
const router = express.Router();
const {
  registerDevice,
  unregisterDevice,
  sendTestPush,
  getReminderStatus,
} = require("../controllers/deviceController");
const { protect } = require("../middleware/authMiddleware");

router.post("/", protect, registerDevice);
router.delete("/", protect, unregisterDevice);
router.get("/reminder", protect, getReminderStatus);
router.post("/test", protect, sendTestPush);

module.exports = router;
