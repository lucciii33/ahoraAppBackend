const express = require("express");
const router = express.Router();
const {
  listConversations,
  getConversation,
  createConversation,
  sendMessage,
} = require("../controllers/conversationController");
const { protect } = require("../middleware/authMiddleware");

router.get("/", protect, listConversations);
router.post("/", protect, createConversation);
router.get("/:id", protect, getConversation);
router.post("/:id/messages", protect, sendMessage);

module.exports = router;
