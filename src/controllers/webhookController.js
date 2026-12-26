const catchAsync = require("../utils/catchAsync");
const TicketBooking = require("../models/TicketBooking");
const Coupon = require("../models/Coupon");
const { reserveCapacity, releaseCapacity } = require("../helper/capacityHelper");
const { processPendingTickets } = require("../workers/ticketGenerator");
const ENVIRONMENT = require("../config/env");
const crypto = require("crypto");

const ticketBookingWebHook = catchAsync(async (req, res, next) => {
    const signature = req.headers["x-razorpay-signature"];
    const body = req.body;
    const webhookSecret = ENVIRONMENT.RAZORPAY_WEBHOOK_SECRET || ENVIRONMENT.RAZORPAY_KEY_SECRET;

    if (!webhookSecret) return res.status(500).send("Webhook secret not configured");

    const expectedSignature = crypto
        .createHmac("sha256", webhookSecret)
        .update(body)
        .digest("hex");

    if (signature !== expectedSignature) return res.status(400).send("Invalid signature");

    const payload = JSON.parse(body.toString());
    const event = payload.event;
    const payment = payload.payload?.payment?.entity;
    if (!payment) return res.status(200).send("Event ignored");

    if (event === "payment.captured") {
        const prior = await TicketBooking.findOne({ razorpayOrderId: payment.order_id, paymentStatus: { $ne: "paid" } });
        if (prior) {
            const wasReleased = prior.ticketStatus === "cancelled" || prior.paymentStatus === "failed";
            const booking = await TicketBooking.findOneAndUpdate(
                { _id: prior._id, paymentStatus: { $ne: "paid" } },
                {
                    $set: {
                        paymentStatus: "paid",
                        ticketStatus: "pending",
                        seatLockExpiresAt: null,
                        razorpayPaymentId: payment.id,
                        paymentProcessedUsing: "webhook"
                    }
                },
                { new: true }
            );

            if (booking) {
                if (wasReleased) {
                    await reserveCapacity({
                        sessionId: booking.eventSession,
                        tierId: booking.tierId,
                        quantity: booking.quantity
                    });
                }
                if (booking.couponCode) {
                    await Coupon.updateOne({ code: booking.couponCode, isDeleted: false }, { $inc: { usedCount: 1 } });
                }
                setImmediate(() => {
                    processPendingTickets().catch((err) => console.error("Webhook ticket trigger error:", err.message));
                });
            }
        }
    } else if (event === "payment.failed") {
        const booking = await TicketBooking.findOneAndUpdate(
            { razorpayOrderId: payment.order_id, paymentStatus: "pending" },
            {
                $set: {
                    paymentStatus: "failed",
                    ticketStatus: "cancelled",
                    seatLockExpiresAt: null,
                    paymentProcessedUsing: "webhook",
                    notes: payment.error_description || "Payment failed"
                }
            },
            { new: true }
        );
        if (booking) {
            await releaseCapacity({
                sessionId: booking.eventSession,
                tierId: booking.tierId,
                quantity: booking.quantity
            });
        }
    }

    return res.status(200).send("Webhook processed");
});

module.exports = {
    ticketBookingWebHook
};
