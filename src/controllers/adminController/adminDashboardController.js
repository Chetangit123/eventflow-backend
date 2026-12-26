const TicketBooking = require("../../models/TicketBooking");
const Event = require("../../models/Event");
const catchAsync = require("../../utils/catchAsync");
const { successRes } = require("../../utils/responseFormatter");
const mongoose = require("mongoose");
const { resolveScopedEventFilter, getAccessibleEventIds } = require("../../helper/scopeHelper");

const getOverallTicketsFromUsers = catchAsync(async (req, res, next) => {
    const { sessionId, eventId } = req.query;

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);
    const accessibleIds = await getAccessibleEventIds(req.user);

    const baseFilter = {
        isDeleted: false,
        paymentStatus: "paid",
    };

    if (sessionId) {
        baseFilter.eventSession = mongoose.Types.ObjectId.isValid(sessionId)
            ? new mongoose.Types.ObjectId(sessionId)
            : sessionId;
    }

    if (eventScope !== undefined) {
        baseFilter.event = eventScope;
    }

    const userSalesFilter = {
        ...baseFilter,
        generatedBy: "user",
        ticketStatus: { $ne: "cancelled" },
    };

    const eventCountFilter = { isDeleted: false };
    if (accessibleIds !== null) {
        eventCountFilter._id = { $in: accessibleIds };
    }

    const recentBookingFilter = { isDeleted: false };
    if (eventScope !== undefined) {
        recentBookingFilter.event = eventScope;
    } else if (accessibleIds !== null) {
        recentBookingFilter.event = { $in: accessibleIds };
    }

    const [salesAgg, totalEvents, ongoingEvents, upcomingEvents, recentBookings] = await Promise.all([
        TicketBooking.aggregate([
            { $match: userSalesFilter },
            {
                $project: {
                    ticketCount: { $cond: [{ $gt: [{ $size: { $ifNull: ["$tickets", []] } }, 0] }, { $size: "$tickets" }, "$quantity"] },
                    totalAmount: { $ifNull: ["$totalAmount", 0] }
                }
            },
            {
                $group: {
                    _id: null,
                    totalTickets: { $sum: "$ticketCount" },
                    totalAmount: { $sum: "$totalAmount" },
                    totalBookings: { $sum: 1 }
                }
            }
        ]),
        Event.countDocuments(eventCountFilter),
        Event.countDocuments({
            ...eventCountFilter,
            isActive: true,
            startDate: { $lte: new Date() },
            endDate: { $gte: new Date() }
        }),
        Event.countDocuments({
            ...eventCountFilter,
            isActive: true,
            startDate: { $gt: new Date() }
        }),
        TicketBooking.find(recentBookingFilter)
            .sort({ createdAt: -1 })
            .limit(5)
            .populate("event", "title eventType")
            .populate("user", "name email")
            .lean()
    ]);

    const stats = salesAgg[0] || { totalTickets: 0, totalAmount: 0, totalBookings: 0 };

    return successRes(res, 200, true, "Dashboard data fetched successfully", {
        totalTickets: stats.totalTickets,
        totalAmount: stats.totalAmount,
        totalBookings: stats.totalBookings,
        totalEvents,
        ongoingEvents,
        upcomingEvents,
        recentBookings
    });
});

module.exports = { getOverallTicketsFromUsers };
