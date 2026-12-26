const GatekeeperScan = require("../../models/GatekeeperScan");
const TicketBooking = require("../../models/TicketBooking");
const Event = require("../../models/Event");
const AppError = require("../../utils/AppError");
const catchAsync = require("../../utils/catchAsync");
const { successRes } = require("../../utils/responseFormatter");
const moment = require("moment-timezone");
const { getAccessibleEventIds, resolveScopedEventFilter } = require("../../helper/scopeHelper");

function isWithinConfiguredWindow(now, scanDate, startTimeStr, endTimeStr) {
    if (!startTimeStr || !endTimeStr) return true;
    const [sh, sm] = startTimeStr.split(":").map(Number);
    const [eh, em] = endTimeStr.split(":").map(Number);
    if (isNaN(sh) || isNaN(eh)) return true;

    const start = scanDate.clone().hour(sh).minute(sm || 0).second(0);
    let end = scanDate.clone().hour(eh).minute(em || 0).second(59);
    if (end.isBefore(start)) {
        end = end.add(1, "day");
    }
    return now.isBetween(start, end, undefined, "[]");
}

exports.validateTicket = catchAsync(async (req, res, next) => {
    const ticketId = req?.body?.ticketId;
    const gate = req?.body?.gate || req.user?.assignedGate || "Main Gate";
    const gatekeeperId = req.user?._id;

    if (!ticketId) return next(new AppError("Ticket ID is required", 400));

    const booking = await TicketBooking.findOne({ "tickets.ticketId": ticketId, isDeleted: false })
        .populate("event")
        .populate("eventSession");

    if (!booking) {
        await GatekeeperScan.create({
            gatekeeper: gatekeeperId,
            ticketId,
            gate,
            eventSession: null,
            event: null,
            result: "not_found",
            notes: "Invalid Ticket - not found"
        });
        return successRes(res, 404, false, "Invalid Ticket - not found", {});
    }

    const ticket = booking.tickets.find((t) => t.ticketId === ticketId);
    if (!ticket) {
        await GatekeeperScan.create({
            gatekeeper: gatekeeperId,
            ticketId,
            gate,
            eventSession: booking.eventSession?._id || booking.eventSession,
            event: booking.event?._id || booking.event,
            result: "not_found",
            notes: "Invalid Ticket - not found"
        });
        return successRes(res, 404, false, "Invalid Ticket - not found", {});
    }

    // Enforce Gatekeeper event assignment scope
    const accessibleEventIds = await getAccessibleEventIds(req.user);
    if (
        accessibleEventIds !== null &&
        !accessibleEventIds.some((id) => String(id) === String(booking.event?._id))
    ) {
        await GatekeeperScan.create({
            gatekeeper: gatekeeperId,
            ticketId,
            gate,
            attendeeName: ticket.attendeeName || "",
            eventSession: booking.eventSession?._id,
            event: booking.event?._id,
            result: "invalid",
            notes: "Gatekeeper not assigned to this event"
        });
        return successRes(res, 403, false, "You are not assigned to check in tickets for this event", {
            ticketId: ticket.ticketId,
            attendeeName: ticket.attendeeName,
            eventName: booking.event?.title,
            tierName: ticket.tierName || booking.tierName || "",
            gate
        });
    }

    const now = moment().tz("Asia/Kolkata");
    ticket.scanHistory = ticket.scanHistory || [];

    const baseExtraData = {
        ticketId: ticket.ticketId,
        attendeeName: ticket.attendeeName,
        tierName: ticket.tierName || booking.tierName || (ticket.validForAllDays ? "Season Pass" : "Standard"),
        eventName: booking.event?.title,
        eventType: booking.event?.eventType,
        validForAllDays: ticket.validForAllDays,
        isVipTicket: ticket.isVipTicket,
        generatedBy: booking.generatedBy || null,
        gate,
        eventDateTime: `${booking.eventSession?.date} | ${booking.eventSession?.startTime}-${booking.eventSession?.endTime}`
    };

    let result = "valid";
    let responseMsg = "Ticket validated successfully";
    let extraData = { ...baseExtraData };

    const eventStart = moment.utc(booking.event.startDate).tz("Asia/Kolkata").startOf("day");
    const eventEnd = moment.utc(booking.event.endDate).tz("Asia/Kolkata").endOf("day");

    if (booking.ticketStatus === "cancelled") {
        result = "invalid";
        responseMsg = "This booking has been cancelled";
    } else if (ticket.isVipTicket || ticket.validForAllDays) {
        if (now.isBefore(eventStart, "day") || now.isAfter(eventEnd, "day")) {
            result = "invalid";
            responseMsg = "Ticket cannot be scanned outside event dates";
        }
    } else {
        const sessionDate = moment.utc(booking.eventSession.date).tz("Asia/Kolkata").startOf("day");
        if (!now.isSame(sessionDate, "day")) {
            result = "invalid";
            responseMsg = "Ticket not valid for today";
        }
    }

    if (!ticket.validForAllDays && !ticket.isVipTicket && result === "valid") {
        if (booking.eventSession?.status === "cancelled") {
            result = "invalid";
            responseMsg = "This event session has been cancelled";
        } else if (booking.eventSession?.status === "completed") {
            result = "invalid";
            responseMsg = "This event session has already been completed";
        }
    }

    if (ticket.status !== "generated" && result === "valid") {
        result = "invalid";
        responseMsg = "Ticket not active";
    } else if (booking.paymentStatus !== "paid" && result === "valid") {
        result = "invalid";
        responseMsg = "Payment not verified";
    }

    if (result === "valid") {
        const scanDate = (ticket.isVipTicket || ticket.validForAllDays)
            ? now.clone().startOf("day")
            : moment.utc(booking.eventSession.date).tz("Asia/Kolkata").startOf("day");

        const windowStart = booking.eventSession?.checkInStartTime || booking.event?.checkInStartTime;
        const windowEnd = booking.eventSession?.checkInEndTime || booking.event?.checkInEndTime;

        if (!isWithinConfiguredWindow(now, scanDate, windowStart, windowEnd)) {
            result = "invalid";
            responseMsg = `Ticket can only be scanned between ${windowStart} and ${windowEnd}`;
        } else {
            const alreadyScannedToday = ticket.scanHistory.some((scan) =>
                moment(scan.scannedAt).tz("Asia/Kolkata").isSame(scanDate, "day")
            );

            if (alreadyScannedToday) {
                result = "already_scanned";
                responseMsg = "Ticket already used for today";
                const lastScan = ticket.scanHistory[ticket.scanHistory.length - 1];
                extraData.scannedAt = lastScan?.scannedAt;
            } else {
                const scanEntry = { scannedAt: now.toDate(), gate, session: booking.eventSession._id };
                ticket.scanHistory.push(scanEntry);
                if (!ticket.isVipTicket && !ticket.validForAllDays) {
                    ticket.scanned = true;
                    ticket.scannedAt = now.toDate();
                }

                booking.markModified("tickets");
                await booking.save();
                extraData.scannedAt = now.toDate();
            }
        }
    }

    await GatekeeperScan.create({
        gatekeeper: gatekeeperId,
        ticketId,
        gate,
        attendeeName: ticket.attendeeName || "",
        eventSession: booking.eventSession?._id,
        event: booking.event?._id,
        result,
        notes: responseMsg
    });

    return successRes(
        res,
        result === "valid" ? 200 : 400,
        result === "valid",
        responseMsg,
        extraData
    );
});

exports.getScannedHistory = catchAsync(async (req, res, next) => {
    const gatekeeperId = req.user?._id;
    if (!gatekeeperId) return next(new AppError("Unauthorized - Gatekeeper required", 401));

    const {
        eventId,
        sessionId,
        search,
        result,
        page = 1,
        limit = 10,
        sortBy = "scannedAt",
        sortOrder = "desc"
    } = req.query;

    const filters = { gatekeeper: gatekeeperId, isDeleted: false };
    if (eventId) filters.event = eventId;
    if (sessionId) filters.eventSession = sessionId;
    if (search) {
        filters.$or = [
            { ticketId: { $regex: search, $options: "i" } },
            { attendeeName: { $regex: search, $options: "i" } },
            { gate: { $regex: search, $options: "i" } }
        ];
    }

    if (result && result !== "all") {
        const resultMap = {
            valid: "valid",
            invalid: "not_found",
            already_used: "already_scanned"
        };
        filters.result = resultMap[result] || result;
    }

    const sort = { [sortBy]: sortOrder === "asc" ? 1 : -1 };
    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const perPage = parseInt(limit, 10);

    const scans = await GatekeeperScan.find(filters)
        .populate({ path: "eventSession", select: "specialNameOfDay date startTime endTime" })
        .populate({ path: "event", select: "title" })
        .populate({ path: "gatekeeper", select: "name" })
        .sort(sort)
        .skip(skip)
        .limit(perPage)
        .lean();

    const formattedScans = scans.map((scan) => ({
        ...scan,
        ticketRef: scan.ticketRef || { attendeeName: scan.attendeeName || null, status: scan.result }
    }));

    const total = await GatekeeperScan.countDocuments(filters);

    return successRes(res, 200, true, "Scanned history fetched", {
        totalDocument: total,
        page: parseInt(page, 10),
        limit: perPage,
        totalPages: Math.ceil(total / perPage),
        scans: formattedScans
    });
});

exports.getGatekeeperStats = catchAsync(async (req, res, next) => {
    const { eventId } = req.query;
    const accessibleIds = await getAccessibleEventIds(req.user);

    const eventsFilter = { isDeleted: false, isActive: true };
    if (accessibleIds !== null) {
        eventsFilter._id = { $in: accessibleIds };
    }

    const assignedEvents = await Event.find(eventsFilter)
        .select("title startDate endDate checkInStartTime checkInEndTime venueName")
        .sort({ startDate: -1 })
        .lean();

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);

    const bookingFilter = {
        isDeleted: false,
        paymentStatus: "paid",
        ticketStatus: { $ne: "cancelled" }
    };
    if (eventScope !== undefined) bookingFilter.event = eventScope;

    const bookings = await TicketBooking.find(bookingFilter).select("quantity tickets").lean();

    let totalIssuedTickets = 0;
    let checkedInTickets = 0;
    bookings.forEach((b) => {
        if (Array.isArray(b.tickets) && b.tickets.length > 0) {
            totalIssuedTickets += b.tickets.length;
            b.tickets.forEach((t) => {
                if (t.scanned || (t.scanHistory && t.scanHistory.length > 0)) {
                    checkedInTickets += 1;
                }
            });
        } else {
            totalIssuedTickets += Number(b.quantity || 0);
        }
    });

    const scanMatch = { gatekeeper: req.user._id, isDeleted: false };
    if (eventScope !== undefined) scanMatch.event = eventScope;

    const scanBreakdownAgg = await GatekeeperScan.aggregate([
        { $match: scanMatch },
        { $group: { _id: "$result", count: { $sum: 1 } } }
    ]);

    const scanBreakdown = { valid: 0, already_scanned: 0, invalid: 0 };
    scanBreakdownAgg.forEach((s) => {
        if (s._id === "valid") scanBreakdown.valid += s.count;
        else if (s._id === "already_scanned") scanBreakdown.already_scanned += s.count;
        else scanBreakdown.invalid += s.count;
    });

    return successRes(res, 200, true, "Gatekeeper stats fetched", {
        assignedGate: req.user.assignedGate || "Main Gate",
        assignedEvents,
        totalIssuedTickets,
        checkedInTickets,
        pendingCheckIns: Math.max(0, totalIssuedTickets - checkedInTickets),
        scanBreakdown
    });
});

exports.lookupTickets = catchAsync(async (req, res, next) => {
    const { q = "", eventId } = req.query;
    const query = String(q || "").trim();
    if (query.length < 2) {
        return successRes(res, 200, true, "Enter at least 2 characters to search", []);
    }

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);
    const regex = new RegExp(query, "i");

    const filter = {
        isDeleted: false,
        paymentStatus: "paid",
        ticketStatus: { $ne: "cancelled" },
        $or: [
            { "tickets.ticketId": regex },
            { "tickets.attendeeName": regex },
            { "attendeeDetails.name": regex },
            { "attendeeDetails.phone": regex }
        ]
    };
    if (eventScope !== undefined) filter.event = eventScope;

    const bookings = await TicketBooking.find(filter)
        .populate("event", "title checkInStartTime checkInEndTime")
        .populate("eventSession", "specialNameOfDay date startTime endTime")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

    const results = [];
    bookings.forEach((b) => {
        (b.tickets || []).forEach((t, idx) => {
            const guest = b.attendeeDetails?.[idx] || b.attendeeDetails?.[0] || {};
            const resolvedName = t.attendeeName || guest.name || "Guest";
            const guestPhone = guest.phone || "";
            if (
                regex.test(t.ticketId) ||
                regex.test(resolvedName) ||
                regex.test(guestPhone)
            ) {
                results.push({
                    bookingId: b._id,
                    ticketId: t.ticketId,
                    attendeeName: resolvedName,
                    phone: guestPhone,
                    tierName: t.tierName || b.tierName || (t.validForAllDays ? "Season Pass" : "Standard"),
                    eventTitle: b.event?.title || "",
                    sessionName: b.eventSession?.specialNameOfDay || "",
                    sessionDate: b.eventSession?.date,
                    scanned: Boolean(t.scanned || (t.scanHistory && t.scanHistory.length > 0)),
                    lastScannedAt: t.scanHistory?.length ? t.scanHistory[t.scanHistory.length - 1].scannedAt : null
                });
            }
        });
    });

    return successRes(res, 200, true, "Lookup results fetched", results.slice(0, 25));
});
