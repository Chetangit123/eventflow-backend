const express = require("express");
const router = express.Router();
const authController = require("../controllers/commonController/authController");
const TicketBookingController = require("../controllers/userController/ticketBookingController");
const eventManagementController = require("../controllers/commonController/eventManagementController");
const adminCategoryController = require("../controllers/adminController/adminCategoryController");
const adminCouponController = require("../controllers/adminController/adminCouponController");
const engagementController = require("../controllers/commonController/engagementController");
const adminCmsController = require("../controllers/adminController/adminCmsController");
const policyController = require("../controllers/userController/policyController");
const contactUsController = require("../controllers/userController/contactUsController");
const { protect } = require("../utils/jwt");
const { uploadUserProfile } = require("../services/multer");

router.post('/create-user', authController.createUser);
router.post('/upload-avatar', uploadUserProfile, authController.uploadAvatar);
router.put('/verify-email-with-link', authController.verifyEmailWithLink);
router.post('/resend-verification-email', authController.resendVerificationEmail);
router.post('/login-user', authController.loginUser);
router.get('/get-user-profile', protect('user'), authController.getUserProfile);
router.put('/update-user-profile', protect('user'), authController.updateUserProfile);
router.put('/change-password', protect('user'), authController.changePassword);
router.post('/forget-password', authController.forgetPassowrd);
router.put('/reset-password', authController.resetPassword);

/** Event Discovery & Settings */
router.get('/get-all-events', (req, res, next) => {
    req.query.visibleOnly = "true";
    next();
}, eventManagementController.getAllEvents);
router.get('/get-event', eventManagementController.getEvent);
router.get('/get-event-session', eventManagementController.getEventSessionBySessionId);
router.get('/get-categories', (req, res, next) => {
    req.query.activeOnly = "true";
    next();
}, adminCategoryController.getCategories);
router.get('/site-settings', adminCmsController.getPublicCmsData);
router.get('/banners', adminCmsController.getPublicCmsData);

/** Ticket Booking & Coupons */
router.post('/validate-coupon', protect('user'), adminCouponController.validateCoupon);
router.post('/book-tickets', protect('user'), TicketBookingController.bookTickets);
router.post('/verify-ticket-payment', protect('user'), TicketBookingController.verifyTicketPayment);
router.post('/release-booking-hold', protect('user'), TicketBookingController.releaseBookingHold);
router.post('/cancel-booking', protect('user'), TicketBookingController.cancelBooking);
router.post('/resend-ticket-email', protect('user'), TicketBookingController.resendTicketEmail);
router.get('/get-all-ticket-bookings', protect('user'), TicketBookingController.getTicketBookings);
router.get('/get-booking-by-id', protect('user'), TicketBookingController.getBookingById);

/** Engagement (Waitlist, Inquiries, Saved Events) */
router.post('/join-waitlist', engagementController.joinWaitlist);
router.post('/submit-inquiry', engagementController.submitInquiry);
router.post('/toggle-save-event', protect('user'), engagementController.toggleSaveEvent);
router.get('/saved-events', protect('user'), engagementController.getSavedEvents);

/** Policy & Contact */
router.get("/get-policy", policyController.getPolicy);
router.post('/contact-us', contactUsController.createContactUs);

module.exports = router;
