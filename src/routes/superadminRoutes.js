const express = require("express");
const router = express.Router();
const authController = require("../controllers/commonController/authController");
const adminManagerController = require("../controllers/adminController/adminManagerController");
const adminGatekeeperController = require("../controllers/adminController/adminGatekeeperController");
const adminCategoryController = require("../controllers/adminController/adminCategoryController");
const adminPolicyController = require("../controllers/adminController/adminPolicyController");
const bookingController = require("../controllers/commonController/bookingController");
const contactUsController = require("../controllers/adminController/contactUsController");
const ticketManagementController = require("../controllers/commonController/ticketManagementController");
const adminDisputeController = require("../controllers/adminController/adminDisputeController");
const adminDashboardController = require("../controllers/adminController/adminDashboardController");
const adminCouponController = require("../controllers/adminController/adminCouponController");
const engagementController = require("../controllers/commonController/engagementController");
const adminVendorController = require("../controllers/adminController/adminVendorController");
const adminOperationsController = require("../controllers/adminController/adminOperationsController");
const adminAnalyticsController = require("../controllers/adminController/adminAnalyticsController");
const adminCmsController = require("../controllers/adminController/adminCmsController");
const adminTicketTemplateController = require("../controllers/adminController/adminTicketTemplateController");
const { protect } = require("../utils/jwt");
const { validateBody, validateQuery } = require("../middlewares/validate");
const categoryValidation = require("../validations/categoryValidation");
const { uploadCategoryIcon, uploadOperationAsset, uploadSiteAsset } = require("../services/multer");
const { generateTicketFromAdminSideSchema } = require("../validations/eventValidation");

router.post('/login-admin', authController.loginAdmin);
router.get('/get-admin-profile', protect('superadmin', 'event_manager', 'gatekeeper'), authController.getUserProfile);
router.put('/update-admin-profile', protect('superadmin', 'event_manager', 'gatekeeper'), authController.updateUserProfile);
router.put('/change-password', protect('superadmin', 'event_manager', 'gatekeeper'), authController.changePassword);
router.post('/forget-password', authController.forgetPassowrd);
router.put('/reset-password', authController.resetPassword);

/** Event-Manager Management Routes */
router.post('/create-event-manager', protect('superadmin'), adminManagerController.createEventManager);
router.get('/get-all-event-managers', protect('superadmin'), adminManagerController.getAllEventManagers);
router.get('/get-event-manager', protect('superadmin'), adminManagerController.getEventManager);
router.put('/block-unblock-event-manager', protect('superadmin'), adminManagerController.blockUnblockManager);
router.put('/update-event-manager', protect('superadmin'), adminManagerController.updateManagerProfile);
router.put('/delete-event-manager', protect('superadmin'), adminManagerController.deleteEventManager);
router.get('/search-event-manager', protect('superadmin'), adminManagerController.searchEventManager);

/** Gatekeeper Management Routes */
router.post('/create-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.createGatekeeper);
router.get('/get-all-gatekeepers', protect('superadmin', 'event_manager'), adminGatekeeperController.getAllGatekeepers);
router.get('/get-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.getGatekeeper);
router.put('/block-unblock-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.blockUnblockGatekeeper);
router.put('/update-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.updateGatekeeperProfile);
router.put('/delete-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.deleteGatekeeper);
router.get('/search-gatekeeper', protect('superadmin', 'event_manager'), adminGatekeeperController.searchGateKeeper);

/** Event Category Management */
router.post('/upload-category-icon', protect('superadmin'), uploadCategoryIcon, adminCategoryController.uploadCategoryIcon);
router.post('/create-category', protect('superadmin'), validateBody(categoryValidation.createCategoryValidation), adminCategoryController.createCategory);
router.get('/get-categories', protect('superadmin', 'event_manager'), adminCategoryController.getCategories);
router.get('/get-category', protect('superadmin', 'event_manager'), validateQuery(categoryValidation.getCategoryValidation), adminCategoryController.getCategory);
router.put('/update-category', protect('superadmin'), validateBody(categoryValidation.updateCategoryValidation), adminCategoryController.updateCategory);
router.put('/delete-category', protect('superadmin'), validateBody(categoryValidation.deleteCategoryValidation), adminCategoryController.deleteCategory);

/** Policy Management */
router.post("/create-or-update-policy", protect("superadmin"), adminPolicyController.createOrUpdatePolicy);
router.get("/get-policy", protect("superadmin"), adminPolicyController.getPolicy);
router.get("/get-all-policy", protect("superadmin"), adminPolicyController.getAllPolicies);
router.put("/delete-policy", protect("superadmin"), adminCmsController.deletePolicy);

/** Reports & Contact */
router.get('/ticket-reports', protect('superadmin', 'event_manager'), bookingController.getTicketReport);
router.get("/get-all-contacts", protect("superadmin"), contactUsController.getAllContactUs);

/** Ticket Generation */
router.post('/genrate-ticket-admin', protect('superadmin', 'event_manager'), validateBody(generateTicketFromAdminSideSchema), ticketManagementController.generateTicketFromAdminSide);
router.get('/get-generated-tickets', protect('superadmin', 'event_manager'), ticketManagementController.getAllGeneratedByTicketId);

/** Dispute & Payment Management */
router.get('/search-booking', protect('superadmin'), adminDisputeController.searchBookings);
router.get('/check-payment-status', protect('superadmin'), adminDisputeController.checkPaymentStatus);
router.put('/update-payment-status', protect('superadmin'), adminDisputeController.updatePaymentStatus);
router.get('/get-all-payments', protect('superadmin'), adminDisputeController.getOverallPayments);

/** Event & Ticket Dashboard */
router.get('/overall-tickets-from-users', protect('superadmin', 'event_manager'), adminDashboardController.getOverallTicketsFromUsers);

/** Coupon Management */
router.post('/create-coupon', protect('superadmin', 'event_manager'), adminCouponController.createCoupon);
router.get('/get-coupons', protect('superadmin', 'event_manager'), adminCouponController.getCoupons);
router.put('/update-coupon', protect('superadmin', 'event_manager'), adminCouponController.updateCoupon);
router.put('/delete-coupon', protect('superadmin', 'event_manager'), adminCouponController.deleteCoupon);

/** Waitlist & Inquiries */
router.get('/get-waitlist', protect('superadmin', 'event_manager'), engagementController.getWaitlist);
router.put('/update-waitlist-status', protect('superadmin', 'event_manager'), engagementController.updateWaitlistStatus);
router.get('/get-inquiries', protect('superadmin'), engagementController.getInquiries);
router.put('/update-inquiry-status', protect('superadmin'), engagementController.updateInquiryStatus);

/** Vendor Management */
router.post('/vendors', protect('superadmin', 'event_manager'), adminVendorController.createVendor);
router.get('/vendors', protect('superadmin', 'event_manager'), adminVendorController.getVendors);
router.put('/vendors', protect('superadmin', 'event_manager'), adminVendorController.updateVendor);
router.put('/vendors/delete', protect('superadmin', 'event_manager'), adminVendorController.deleteVendor);
router.get('/event-vendors', protect('superadmin', 'event_manager'), adminVendorController.getEventVendors);
router.post('/event-vendors', protect('superadmin', 'event_manager'), adminVendorController.assignVendorToEvent);
router.put('/event-vendors', protect('superadmin', 'event_manager'), adminVendorController.updateEventVendor);
router.put('/event-vendors/delete', protect('superadmin', 'event_manager'), adminVendorController.removeEventVendor);

/** Event Operations (Budget, Expenses, P&L, Lineup, Sponsors, Tasks) */
router.post('/operations/upload-asset', protect('superadmin', 'event_manager'), uploadOperationAsset, adminOperationsController.uploadOperationAsset);
router.get('/operations/overview', protect('superadmin', 'event_manager'), adminOperationsController.getEventOperationsOverview);
router.put('/operations/budget', protect('superadmin', 'event_manager'), adminOperationsController.updateEventBudget);
router.post('/operations/expenses', protect('superadmin', 'event_manager'), adminOperationsController.createExpense);
router.put('/operations/expenses', protect('superadmin', 'event_manager'), adminOperationsController.updateExpense);
router.put('/operations/expenses/delete', protect('superadmin', 'event_manager'), adminOperationsController.deleteExpense);
router.post('/operations/lineup', protect('superadmin', 'event_manager'), adminOperationsController.upsertLineupItem);
router.put('/operations/lineup/delete', protect('superadmin', 'event_manager'), adminOperationsController.deleteLineupItem);
router.post('/operations/sponsors', protect('superadmin', 'event_manager'), adminOperationsController.upsertSponsorItem);
router.put('/operations/sponsors/delete', protect('superadmin', 'event_manager'), adminOperationsController.deleteSponsorItem);
router.post('/operations/tasks', protect('superadmin', 'event_manager'), adminOperationsController.createEventTask);
router.put('/operations/tasks', protect('superadmin', 'event_manager'), adminOperationsController.updateEventTask);
router.put('/operations/tasks/delete', protect('superadmin', 'event_manager'), adminOperationsController.deleteEventTask);

/** Analytics & CSV Exports */
router.get('/analytics', protect('superadmin', 'event_manager'), adminAnalyticsController.getAnalytics);
router.get('/export/attendees', protect('superadmin', 'event_manager'), adminAnalyticsController.exportAttendeesCsv);
router.get('/export/payments', protect('superadmin'), adminAnalyticsController.exportPaymentsCsv);
router.get('/export/expenses', protect('superadmin', 'event_manager'), adminAnalyticsController.exportExpensesCsv);
router.get('/export/scans', protect('superadmin', 'event_manager'), adminAnalyticsController.exportScansCsv);

/** Website CMS & Hero Banners */
router.post('/cms/upload-asset', protect('superadmin', 'event_manager'), uploadSiteAsset, adminCmsController.uploadSiteAsset);
router.get('/cms/settings', protect('superadmin'), adminCmsController.getCmsSettings);
router.put('/cms/settings', protect('superadmin'), adminCmsController.updateCmsSettings);
router.get('/cms/banners', protect('superadmin'), adminCmsController.getAllBanners);
router.post('/cms/banners', protect('superadmin'), adminCmsController.createBanner);
router.put('/cms/banners', protect('superadmin'), adminCmsController.updateBanner);
router.put('/cms/banners/delete', protect('superadmin'), adminCmsController.deleteBanner);

/** Ticket Studio & Pre-Seeded Templates */
router.get('/ticket-templates', protect('superadmin', 'event_manager'), adminTicketTemplateController.getTemplates);
router.get('/ticket-templates/detail', protect('superadmin', 'event_manager'), adminTicketTemplateController.getTemplateById);
router.post('/ticket-templates', protect('superadmin', 'event_manager'), adminTicketTemplateController.createTemplate);
router.put('/ticket-templates', protect('superadmin', 'event_manager'), adminTicketTemplateController.updateTemplate);
router.post('/ticket-templates/duplicate', protect('superadmin', 'event_manager'), adminTicketTemplateController.duplicateTemplate);
router.put('/ticket-templates/delete', protect('superadmin', 'event_manager'), adminTicketTemplateController.deleteTemplate);
router.post('/ticket-templates/reset-presets', protect('superadmin'), adminTicketTemplateController.resetPresetTemplates);
router.post('/ticket-templates/preview-download', protect('superadmin', 'event_manager'), adminTicketTemplateController.previewDownload);

module.exports = router;
