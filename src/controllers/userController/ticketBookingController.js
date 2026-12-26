const AppError = require("../../utils/AppError");
const catchAsync = require("../../utils/catchAsync");
const EventSession = require("../../models/EventSession");
const Event = require("../../models/Event");
const TicketBooking = require("../../models/TicketBooking");
const Coupon = require("../../models/Coupon");
const { successRes } = require("../../utils/responseFormatter");
const User = require("../../models/User");
const QueryBuilder = require("../../services/queryBuilder");
const Razorpay = require("razorpay");
const ENVIRONMENT = require("../../config/env");
const crypto = require("crypto");
const { evaluateCoupon } = require("../adminController/adminCouponController");
const { reserveCapacity, releaseCapacity } = require("../../helper/capacityHelper");
const { generateTicketsForBooking } = require("../../services/ticket.service");
const { processPendingTickets } = require("../../workers/ticketGenerator");
const { isValidId } = require("../../utils/helper");

const SEAT_LOCK_MINUTES = 10;

const razorpay = ENVIRONMENT.RAZORPAY_KEY_ID && ENVIRONMENT.RAZORPAY_KEY_SECRET
    ? new Razorpay({
        key_id: ENVIRONMENT.RAZORPAY_KEY_ID,
        key_secret: ENVIRONMENT.RAZORPAY_KEY_SECRET,
    })
    : null;

exports.bookTickets = catchAsync(async (req, res, next) => {
    const {
        eventSession,
        event,
        quantity,
        attendeeDetails,
        isSessionPass = false,
        tierId = null,
        couponCode = null
    } = req.body;
    const userId = req.user._id;

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
        return next(new AppError("Quantity must be a positive integer", 400));
    }

    if (!eventSession || !event || !attendeeDetails?.length) {
        return next(new AppError("All fields are required", 400));
    }
    if (!isValidId(event) || !isValidId(eventSession) || (tierId && !isValidId(tierId))) {
        return next(new AppError("Invalid event or session identifier", 400));
    }

    const findUser = await User.findOne({ _id: userId, isDeleted: false });
    if (!findUser) return next(new AppError("User not found", 404));

    const eventData = await Event.findOne({ _id: event, isDeleted: false });
    if (!eventData) return next(new AppError("Event not found", 404));

    const limitPerBooking = eventData.maxTicketsPerBooking || ENVIRONMENT.MAX_TICKETS_PER_BOOKING || 10;
    if (qty > limitPerBooking) {
        return next(new AppError(`You can book a maximum of ${limitPerBooking} tickets at a time`, 400));
    }

    if (eventData.collectAttendeeDetailsPerTicket && attendeeDetails.length !== qty) {
        return next(new AppError(`Please provide attendee details for all ${qty} tickets`, 400));
    }

    for (let idx = 0; idx < attendeeDetails.length; idx++) {
        const guest = attendeeDetails[idx];
        const guestLabel = attendeeDetails.length > 1 ? `Guest #${idx + 1}` : "Attendee";
        const cleanName = String(guest?.name || "").trim();
        if (!cleanName || cleanName.length < 2) {
            return next(new AppError(`${guestLabel} full name must be at least 2 characters`, 400));
        }
        const rawPhone = String(guest?.phone || "").trim();
        if (idx === 0 && !rawPhone) {
            return next(new AppError(`${guestLabel} 10-digit mobile number is required`, 400));
        }
        if (rawPhone) {
            if (!/^\d+$/.test(rawPhone)) {
                return next(new AppError(`${guestLabel} phone number must contain digits only`, 400));
            }
            if (rawPhone.length !== 10) {
                return next(new AppError(`${guestLabel} phone number must be exactly 10 digits (entered ${rawPhone.length})`, 400));
            }
        }
        const cleanEmail = String(guest?.email || "").trim();
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return next(new AppError(`${guestLabel} email address is invalid`, 400));
        }
    }

    const sessionData = await EventSession.findOne({ _id: eventSession, event, isDeleted: false });
    if (!sessionData) return next(new AppError("Event session not found", 404));

    if (sessionData.status === "cancelled" || sessionData.status === "completed") {
        return next(new AppError(`This session is ${sessionData.status}`, 400));
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const sessionDate = new Date(sessionData.date);
    sessionDate.setUTCHours(0, 0, 0, 0);

    if (sessionDate < today) {
        return next(new AppError("This event session has already expired", 400));
    }

    let pricePerTicket = 0;
    let validForAllDays = false;
    let isVipTicket = false;
    let resolvedTierId = null;
    let resolvedTierName = "";

    if (isSessionPass) {
        if (eventData.eventType !== "multi_session" || !eventData.enableSeasonPass) {
            return next(new AppError("Season pass is not enabled for this event", 400));
        }
        if (eventData.seasonPassPrice !== null && eventData.seasonPassPrice !== undefined) {
            pricePerTicket = Number(eventData.seasonPassPrice);
        } else {
            const allSessions = await EventSession.find({ event, isDeleted: false, status: { $ne: "cancelled" } });
            pricePerTicket = allSessions.reduce((sum, s) => sum + Number(s.pricePerTicket || 0), 0);
        }
        validForAllDays = true;
        resolvedTierName = "Season Pass";
    } else if (Array.isArray(sessionData.ticketTiers) && sessionData.ticketTiers.length > 0) {
        const selectedTier = tierId
            ? sessionData.ticketTiers.id(tierId)
            : sessionData.ticketTiers.find((t) => t.isActive !== false);
        if (!selectedTier || selectedTier.isActive === false) {
            return next(new AppError("Selected ticket tier is unavailable", 400));
        }
        if (selectedTier.remainingCapacity < qty) {
            return next(new AppError(`Only ${selectedTier.remainingCapacity} ticket(s) left in ${selectedTier.name}`, 400));
        }
        pricePerTicket = Number(selectedTier.price || 0);
        resolvedTierId = selectedTier._id;
        resolvedTierName = selectedTier.name;
        isVipTicket = Boolean(selectedTier.isVip);
    } else {
        if (sessionData.remainingCapacity < qty) {
            return next(new AppError("Not enough tickets available", 400));
        }
        pricePerTicket = Number(sessionData.pricePerTicket || 0);
    }

    const ticketSubtotal = pricePerTicket * qty;

    // Evaluate Promo Code if provided
    let discountAmount = 0;
    let appliedCouponCode = null;
    if (couponCode && String(couponCode).trim()) {
        const couponCheck = await evaluateCoupon({
            code: couponCode,
            eventId: event,
            subtotal: ticketSubtotal
        });
        if (!couponCheck.valid) {
            return next(new AppError(couponCheck.message, 400));
        }
        discountAmount = couponCheck.discountAmount;
        appliedCouponCode = couponCheck.code;
    }

    const discountedSubtotal = Math.max(0, ticketSubtotal - discountAmount);
    const feePct = Number(eventData.platformFeePercent ?? 5);
    const platformFee = discountedSubtotal > 0 ? Math.round((discountedSubtotal * feePct) / 100) : 0;
    const grandTotal = discountedSubtotal + platformFee;

    // Atomically lock seats right now to prevent overselling
    const reserved = await reserveCapacity({
        sessionId: eventSession,
        tierId: resolvedTierId,
        quantity: qty
    });
    if (!reserved) {
        return next(new AppError("Not enough tickets available", 400));
    }

    // Free RSVP or 100%-discounted booking path
    if (grandTotal === 0) {
        if (appliedCouponCode) {
            await Coupon.updateOne({ code: appliedCouponCode, isDeleted: false }, { $inc: { usedCount: 1 } });
        }

        const booking = await TicketBooking.create({
            user: userId,
            eventSession,
            event,
            quantity: qty,
            attendeeDetails,
            pricePerTicket,
            ticketSubtotal,
            discountAmount,
            couponCode: appliedCouponCode,
            tierId: resolvedTierId,
            tierName: resolvedTierName,
            platformFee: 0,
            totalAmount: 0,
            currency: sessionData.currency || "INR",
            paymentMethod: "free",
            paymentStatus: "paid",
            paymentProcessedUsing: "free-rsvp",
            ticketStatus: "pending",
            tickets: [],
            isVipTicket,
            validForAllDays,
        });

        setImmediate(() => {
            processPendingTickets().catch((err) => console.error("Immediate ticket trigger error:", err.message));
        });

        return successRes(res, 201, true, "RSVP confirmed! Your PNG & PDF passes are being generated.", {
            isFree: true,
            bookingId: booking._id,
            breakdown: {
                ticketSubtotal,
                discountAmount,
                platformFee: 0,
                totalPayable: 0
            }
        });
    }

    if (!razorpay) {
        await releaseCapacity({ sessionId: eventSession, tierId: resolvedTierId, quantity: qty });
        return next(new AppError("Payment gateway is not configured", 500));
    }

    let razorpayOrder;
    try {
        razorpayOrder = await razorpay.orders.create({
            amount: grandTotal * 100,
            currency: sessionData.currency || "INR",
            receipt: `rcpt_${Date.now()}`,
            notes: {
                userId: userId.toString(),
                eventId: event.toString(),
            },
        });
    } catch (rzpErr) {
        await releaseCapacity({ sessionId: eventSession, tierId: resolvedTierId, quantity: qty });
        const reason = rzpErr?.error?.description || rzpErr?.message || "Unknown Razorpay error";
        console.error("Razorpay order creation failed:", rzpErr?.statusCode, reason);
        if (rzpErr?.statusCode === 401) {
            return next(new AppError("Payment gateway authentication failed. Please check Razorpay API credentials.", 502));
        }
        return next(new AppError(`Failed to initiate payment order: ${reason}`, 502));
    }

    const seatLockExpiresAt = new Date(Date.now() + SEAT_LOCK_MINUTES * 60 * 1000);

    const booking = await TicketBooking.create({
        user: userId,
        eventSession,
        event,
        quantity: qty,
        attendeeDetails,
        pricePerTicket,
        ticketSubtotal,
        discountAmount,
        couponCode: appliedCouponCode,
        tierId: resolvedTierId,
        tierName: resolvedTierName,
        platformFee,
        totalAmount: grandTotal,
        currency: sessionData.currency || "INR",
        seatLockExpiresAt,
        paymentMethod: "razorpay",
        paymentStatus: "pending",
        ticketStatus: "pending",
        razorpayOrderId: razorpayOrder.id,
        razorpayPaymentId: null,
        razorpaySignature: null,
        tickets: [],
        isVipTicket,
        validForAllDays,
    });

    return successRes(res, 201, true, "Seats reserved for 10 minutes. Complete payment to confirm.", {
        isFree: false,
        order: razorpayOrder,
        razorpayKeyId: ENVIRONMENT.RAZORPAY_KEY_ID,
        bookingId: booking._id,
        seatLockExpiresAt,
        breakdown: {
            ticketSubtotal,
            discountAmount,
            couponCode: appliedCouponCode,
            platformFee,
            totalPayable: grandTotal,
        },
    });
});

exports.verifyTicketPayment = catchAsync(async (req, res, next) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !orderId) {
        return next(new AppError("All fields are required", 400));
    }
    if (!isValidId(orderId)) {
        return next(new AppError("Invalid booking ID", 400));
    }

    if (!ENVIRONMENT.RAZORPAY_KEY_SECRET) {
        return next(new AppError("Payment gateway is not configured", 500));
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
        .createHmac("sha256", ENVIRONMENT.RAZORPAY_KEY_SECRET)
        .update(body.toString())
        .digest("hex");

    if (expectedSignature !== razorpay_signature) {
        return next(new AppError("Payment verification failed", 400));
    }

    const existingBooking = await TicketBooking.findOne({ _id: orderId, user: req.user._id, isDeleted: false });
    if (!existingBooking) {
        return next(new AppError("Booking not found", 404));
    }
    if (existingBooking.paymentStatus === "paid") {
        return successRes(res, 200, true, "Payment already verified! Tickets will be generated.", existingBooking);
    }

    const wasReleased = existingBooking.ticketStatus === "cancelled" || existingBooking.paymentStatus === "failed";

    const booking = await TicketBooking.findOneAndUpdate(
        { _id: orderId, user: req.user._id, paymentStatus: { $ne: "paid" } },
        {
            $set: {
                razorpayPaymentId: razorpay_payment_id,
                razorpaySignature: razorpay_signature,
                paymentStatus: "paid",
                ticketStatus: "pending",
                seatLockExpiresAt: null,
                paymentProcessedUsing: "verify-api"
            }
        },
        { new: true }
    );

    if (!booking) {
        const current = await TicketBooking.findById(orderId);
        return successRes(res, 200, true, "Payment already verified! Tickets will be generated.", current);
    }

    // If 10-minute seat lock had expired & released seats before payment completed, re-reserve cleanly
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
        processPendingTickets().catch((err) => console.error("Immediate ticket trigger error:", err.message));
    });

    return successRes(
        res,
        200,
        true,
        "Payment verified successfully! Tickets are being generated.",
        booking
    );
});

exports.releaseBookingHold = catchAsync(async (req, res, next) => {
    const { bookingId } = req.body;
    if (!bookingId || !isValidId(bookingId)) return next(new AppError("Valid Booking ID is required", 400));

    const booking = await TicketBooking.findOneAndUpdate(
        { _id: bookingId, user: req.user._id, paymentStatus: "pending" },
        {
            $set: {
                paymentStatus: "failed",
                ticketStatus: "cancelled",
                seatLockExpiresAt: null,
                notes: "Checkout cancelled by user"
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

    return successRes(res, 200, true, "Seat reservation released", null);
});

exports.cancelBooking = catchAsync(async (req, res, next) => {
    const { bookingId, reason } = req.body;
    if (!bookingId || !isValidId(bookingId)) return next(new AppError("Valid Booking ID is required", 400));

    const booking = await TicketBooking.findOne({ _id: bookingId, user: req.user._id, isDeleted: false })
        .populate("event")
        .populate("eventSession");
    if (!booking) return next(new AppError("Booking not found", 404));

    if (booking.ticketStatus === "cancelled") {
        return next(new AppError("This booking is already cancelled", 400));
    }
    if (!booking.event?.allowCancellation) {
        return next(new AppError("Cancellations are not allowed for this event", 400));
    }
    const alreadyScanned = (booking.tickets || []).some((t) => t.scanned || (t.scanHistory?.length > 0));
    if (alreadyScanned) {
        return next(new AppError("Cannot cancel a ticket that has already been scanned", 400));
    }
    const deadlineSourceDate = booking.validForAllDays
        ? (booking.event?.startDate || booking.eventSession?.date)
        : (booking.eventSession?.date || booking.event?.startDate);
    const sessionStart = new Date(deadlineSourceDate);
    if (!booking.validForAllDays && booking.eventSession?.startTime) {
        const [hh, mm] = String(booking.eventSession.startTime).split(":").map(Number);
        if (!isNaN(hh)) sessionStart.setHours(hh, mm || 0, 0, 0);
    } else {
        sessionStart.setHours(23, 59, 59, 999);
    }
    if (sessionStart < new Date()) {
        return next(new AppError("Cannot cancel after the event has started", 400));
    }

    booking.ticketStatus = "cancelled";
    booking.paymentStatus = booking.totalAmount > 0 ? "refunded" : "paid";
    booking.cancelledAt = new Date();
    booking.cancellationReason = reason || "Cancelled by attendee";
    await booking.save();

    await releaseCapacity({
        sessionId: booking.eventSession._id,
        tierId: booking.tierId,
        quantity: booking.quantity
    });

    return successRes(res, 200, true, "Booking cancelled and seats released.", booking);
});

exports.resendTicketEmail = catchAsync(async (req, res, next) => {
    const { bookingId } = req.body;
    if (!bookingId || !isValidId(bookingId)) return next(new AppError("Valid Booking ID is required", 400));

    const booking = await TicketBooking.findOne({ _id: bookingId, user: req.user._id, isDeleted: false });
    if (!booking) return next(new AppError("Booking not found", 404));
    if (booking.paymentStatus !== "paid") {
        return next(new AppError("Tickets are only available for paid/confirmed bookings", 400));
    }

    if (booking.ticketStatus !== "confirmed") {
        await generateTicketsForBooking(booking._id);
    } else {
        // Re-send existing generated files via email
        const path = require("path");
        const fs = require("fs");
        const sendMail = require("../../utils/sendMail");
        const { thanksMailToUser } = require("../../emailTemplates/thanksMailTemplate");
        const { formatTime24to12 } = require("../../utils/helper");

        const fullBooking = await TicketBooking.findById(booking._id)
            .populate("event")
            .populate("eventSession")
            .populate("user");

        const ticketsDir = path.resolve(process.cwd(), "uploads", "tickets");
        const attachments = [];
        for (const t of fullBooking.tickets || []) {
            const pdfFull = path.join(ticketsDir, `${t.ticketId}.pdf`);
            const pngFull = path.join(ticketsDir, `${t.ticketId}.png`);
            if (fs.existsSync(pdfFull)) attachments.push({ filename: `${t.ticketId}.pdf`, path: pdfFull });
            if (fs.existsSync(pngFull)) attachments.push({ filename: `${t.ticketId}.png`, path: pngFull });
        }

        const emailTemplate = thanksMailToUser({
            name: fullBooking.user?.name || "Guest",
            eventName: fullBooking.event?.title || "Event",
            eventDate: fullBooking.eventSession?.date || fullBooking.event?.startDate || new Date(),
            eventTime: formatTime24to12(fullBooking.eventSession?.startTime) || "",
            venue: fullBooking.event?.venueName || "",
            ticketIds: (fullBooking.tickets || []).map((t) => t.ticketId)
        });

        await sendMail({
            to: fullBooking.user?.email,
            subject: `Your Tickets for ${fullBooking.event?.title || "Event"}`,
            text: "Your event tickets (PNG & PDF) are attached.",
            template: emailTemplate,
            attachments
        });
    }

    return successRes(res, 200, true, "Ticket confirmation re-sent to your email!", null);
});

exports.getTicketBookings = catchAsync(async (req, res, next) => {
    const userId = req?.user?.id;
    if (!userId) return next(new AppError("User not found", 404));

    const qb = new QueryBuilder(TicketBooking);

    const ticketBookings = await qb
        .filter({ user: userId })
        .select(
            "_id user eventSession event quantity attendeeDetails pricePerTicket ticketSubtotal discountAmount couponCode tierName totalAmount platformFee currency paymentMethod paymentStatus ticketStatus validForAllDays isVipTicket tickets.ticketId tickets.qrImage tickets.imagePath tickets.pdfPath tickets.attendeeName tickets.tierName tickets.scanned tickets.status tickets.isVipTicket tickets.validForAllDays createdAt"
        )
        .populate("event", "title description venueName address startDate endDate eventType banner allowCancellation cancellationPolicy")
        .populate("eventSession", "specialNameOfDay date startTime endTime")
        .sort({ createdAt: -1 })
        .exec();

    return successRes(
        res,
        200,
        true,
        "Ticket bookings fetched successfully",
        ticketBookings
    );
});

exports.getBookingById = catchAsync(async (req, res, next) => {
    const bookingId = req?.query?.bookingId;
    if (!bookingId || !isValidId(bookingId)) return next(new AppError("Valid Booking ID is required", 400));

    const qb = new QueryBuilder(TicketBooking);

    const ticketBooking = await qb
        .findOne({ _id: bookingId, user: req?.user?.id })
        .populate("event", "title description venueName address startDate endDate eventType banner allowCancellation cancellationPolicy")
        .populate("eventSession", "specialNameOfDay date startTime endTime")
        .exec();

    if (!ticketBooking) return next(new AppError("Ticket booking not found", 404));

    return successRes(
        res,
        200,
        true,
        "Ticket booking fetched successfully",
        ticketBooking
    );
});
