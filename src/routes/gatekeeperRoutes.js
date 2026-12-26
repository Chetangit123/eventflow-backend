const express = require("express");
const router = express.Router();
const ticketCheckingController = require("../controllers/gatekeeperController/ticketCheckingController");
const adminAnalyticsController = require("../controllers/adminController/adminAnalyticsController");
const { protect } = require("../utils/jwt");

router.post('/check-ticket', protect('gatekeeper'), ticketCheckingController.validateTicket);
router.get('/get-scanned-history', protect('gatekeeper'), ticketCheckingController.getScannedHistory);
router.get('/live-stats', protect('gatekeeper'), ticketCheckingController.getGatekeeperStats);
router.get('/lookup-tickets', protect('gatekeeper'), ticketCheckingController.lookupTickets);
router.get('/export-scans', protect('gatekeeper'), adminAnalyticsController.exportScansCsv);

module.exports = router;
