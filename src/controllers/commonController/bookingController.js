const catchAsync = require("../../utils/catchAsync");
const EventSession = require("../../models/EventSession");
const TicketBooking = require("../../models/TicketBooking");
const { successRes } = require("../../utils/responseFormatter");
const mongoose = require("mongoose");
const { resolveScopedEventFilter } = require("../../helper/scopeHelper");

exports.getTicketReport = catchAsync(async (req, res, next) => {
    const { eventId, eventSessionId } = req.query;

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);

    const match = { isDeleted: false };
    if (eventScope !== undefined) match.event = eventScope;
    if (eventSessionId) match.eventSession = new mongoose.Types.ObjectId(eventSessionId);

    const report = await TicketBooking.aggregate([
        { $match: match },
        {
            $group: {
                _id: null,
                totalBookings: { $sum: 1 },
                totalTickets: { $sum: "$quantity" },

                paid: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
                pending: { $sum: { $cond: [{ $eq: ["$paymentStatus", "pending"] }, 1, 0] } },
                failed: { $sum: { $cond: [{ $eq: ["$paymentStatus", "failed"] }, 1, 0] } },
                refunded: { $sum: { $cond: [{ $eq: ["$paymentStatus", "refunded"] }, 1, 0] } },

                confirmed: { $sum: { $cond: [{ $eq: ["$ticketStatus", "confirmed"] }, 1, 0] } },
                processing: { $sum: { $cond: [{ $eq: ["$ticketStatus", "processing"] }, 1, 0] } },
                retrying: { $sum: { $cond: [{ $eq: ["$ticketStatus", "retrying"] }, 1, 0] } },
                failedTickets: { $sum: { $cond: [{ $eq: ["$ticketStatus", "failed"] }, 1, 0] } },
                pendingTickets: { $sum: { $cond: [{ $eq: ["$ticketStatus", "pending"] }, 1, 0] } },
            },
        },
    ]);

    let finalReport = report.length ? report[0] : {};

    if (eventSessionId) {
        const session = await EventSession.findById(eventSessionId).select("totalCapacity remainingCapacity");
        if (session) {
            finalReport.totalCapacity = session.totalCapacity;
            finalReport.remainingCapacity = session.remainingCapacity;
        }
    }

    return successRes(res, 200, true, "Ticket report fetched successfully", finalReport);
});
