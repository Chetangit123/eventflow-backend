const mongoose = require('mongoose');
const Event = require('../../models/Event');
const EventSession = require('../../models/EventSession');
const TicketBooking = require('../../models/TicketBooking');
const Expense = require('../../models/Expense');
const GatekeeperScan = require('../../models/GatekeeperScan');
const catchAsync = require('../../utils/catchAsync');
const { successRes } = require('../../utils/responseFormatter');
const { isValidId } = require('../../utils/helper');
const { getAccessibleEventIds, resolveScopedEventFilter, assertEventAccess } = require('../../helper/scopeHelper');
const { sendCsvResponse } = require('../../helper/csvHelper');

function formatDateKey(d) {
    return new Date(d).toISOString().split('T')[0];
}

exports.getAnalytics = catchAsync(async (req, res, next) => {
    const { eventId, days = '30' } = req.query;

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);
    const allAccessibleIds = await getAccessibleEventIds(req.user);

    const eventsDropdownQuery = { isDeleted: false };
    if (allAccessibleIds !== null) {
        eventsDropdownQuery._id = { $in: allAccessibleIds };
    }

    const eventsListQuery = { isDeleted: false };
    if (eventScope !== undefined) {
        eventsListQuery._id = eventScope;
    }

    let sinceDate = null;
    if (days !== 'all') {
        const numDays = Math.max(1, parseInt(days, 10) || 30);
        sinceDate = new Date();
        sinceDate.setDate(sinceDate.getDate() - numDays);
        sinceDate.setHours(0, 0, 0, 0);
    }

    const bookingMatch = { isDeleted: false };
    if (eventScope !== undefined) bookingMatch.event = eventScope;
    if (sinceDate) bookingMatch.createdAt = { $gte: sinceDate };

    const expenseMatch = { isDeleted: false };
    if (eventScope !== undefined) expenseMatch.event = eventScope;
    if (sinceDate) expenseMatch.expenseDate = { $gte: sinceDate };

    const [dropdownEvents, scopedEvents, scopedSessions, bookings, expenses] = await Promise.all([
        Event.find(eventsDropdownQuery).select('title eventType startDate endDate').sort({ createdAt: -1 }).lean(),
        Event.find(eventsListQuery).select('title eventType status startDate endDate budgetAmount').sort({ startDate: -1 }).lean(),
        EventSession.find(eventScope !== undefined ? { event: eventScope, isDeleted: false } : { isDeleted: false })
            .select('event totalCapacity remainingCapacity')
            .lean(),
        TicketBooking.find(bookingMatch)
            .select('event eventSession quantity totalAmount ticketSubtotal discountAmount platformFee paymentStatus ticketStatus tickets createdAt')
            .lean(),
        Expense.find(expenseMatch)
            .select('event category amount paidAmount expenseDate')
            .lean()
    ]);

    const now = new Date();
    const paidValidBookings = bookings.filter((b) => b.paymentStatus === 'paid' && b.ticketStatus !== 'cancelled');
    const cancelledOrRefunded = bookings.filter((b) => b.ticketStatus === 'cancelled' || b.paymentStatus === 'refunded');

    let totalRevenue = 0;
    let netTicketRevenue = 0;
    let totalPlatformFees = 0;
    let totalDiscount = 0;
    let totalTicketsSold = 0;
    let checkedInCount = 0;

    const dailyMap = new Map();
    const ensureDay = (dateKey) => {
        if (!dailyMap.has(dateKey)) {
            dailyMap.set(dateKey, { date: dateKey, bookings: 0, tickets: 0, revenue: 0, expenses: 0 });
        }
        return dailyMap.get(dateKey);
    };

    const perEventStats = new Map();
    scopedEvents.forEach((ev) => {
        const end = new Date(ev.endDate);
        if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0) end.setUTCHours(23, 59, 59, 999);
        let liveStatus = 'upcoming';
        if (ev.status === 'cancelled' || ev.status === 'completed') liveStatus = ev.status;
        else if (new Date(ev.startDate) <= now && end >= now) liveStatus = 'ongoing';
        else if (end < now) liveStatus = 'completed';

        perEventStats.set(String(ev._id), {
            eventId: String(ev._id),
            title: ev.title,
            eventType: ev.eventType,
            liveStatus,
            startDate: ev.startDate,
            totalCapacity: 0,
            ticketsSold: 0,
            checkedInCount: 0,
            turnoutPercent: 0,
            revenue: 0,
            budgetAmount: Number(ev.budgetAmount || 0),
            totalExpenses: 0,
            paidExpenses: 0,
            netProfitLoss: 0
        });
    });

    scopedSessions.forEach((s) => {
        const row = perEventStats.get(String(s.event));
        if (row) row.totalCapacity += Number(s.totalCapacity || 0);
    });

    paidValidBookings.forEach((b) => {
        const qty = (b.tickets && b.tickets.length > 0) ? b.tickets.length : Number(b.quantity || 0);
        const amt = Number(b.totalAmount || 0);
        const sub = Number(b.ticketSubtotal || 0);
        const disc = Number(b.discountAmount || 0);
        const fee = Number(b.platformFee || 0);
        const scannedTickets = (b.tickets || []).filter((t) => t.scanned || (t.scanHistory && t.scanHistory.length > 0)).length;

        totalRevenue += amt;
        netTicketRevenue += Math.max(0, sub - disc);
        totalPlatformFees += fee;
        totalDiscount += disc;
        totalTicketsSold += qty;
        checkedInCount += scannedTickets;

        const dayBucket = ensureDay(formatDateKey(b.createdAt));
        dayBucket.bookings += 1;
        dayBucket.tickets += qty;
        dayBucket.revenue += amt;

        const evRow = perEventStats.get(String(b.event));
        if (evRow) {
            evRow.ticketsSold += qty;
            evRow.checkedInCount += scannedTickets;
            evRow.revenue += amt;
        }
    });

    const totalRefundedOrCancelled = cancelledOrRefunded.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

    const catMap = new Map();
    let totalExpenses = 0;
    let paidExpenses = 0;

    expenses.forEach((ex) => {
        const amt = Number(ex.amount || 0);
        const paid = Number(ex.paidAmount || 0);
        totalExpenses += amt;
        paidExpenses += paid;

        const cat = ex.category || 'Other';
        if (!catMap.has(cat)) {
            catMap.set(cat, { category: cat, amount: 0, paidAmount: 0, count: 0 });
        }
        const catEntry = catMap.get(cat);
        catEntry.amount += amt;
        catEntry.paidAmount += paid;
        catEntry.count += 1;

        const dayBucket = ensureDay(formatDateKey(ex.expenseDate || ex.createdAt));
        dayBucket.expenses += amt;

        const evRow = perEventStats.get(String(ex.event));
        if (evRow) {
            evRow.totalExpenses += amt;
            evRow.paidExpenses += paid;
        }
    });

    const totalBudget = scopedEvents.reduce((sum, ev) => sum + Number(ev.budgetAmount || 0), 0);

    const eventPnL = Array.from(perEventStats.values()).map((row) => ({
        ...row,
        turnoutPercent: row.ticketsSold > 0 ? Math.round((row.checkedInCount / row.ticketsSold) * 100) : 0,
        netProfitLoss: row.revenue - row.totalExpenses
    }));

    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const expenseByCategory = Array.from(catMap.values()).sort((a, b) => b.amount - a.amount);

    return successRes(res, 200, true, 'Analytics fetched successfully', {
        summary: {
            totalRevenue,
            netTicketRevenue,
            totalPlatformFees,
            totalDiscount,
            totalRefundedOrCancelled,
            totalBookings: paidValidBookings.length,
            totalTicketsSold,
            checkedInCount,
            turnoutPercent: totalTicketsSold > 0 ? Math.round((checkedInCount / totalTicketsSold) * 100) : 0,
            totalBudget,
            totalExpenses,
            paidExpenses,
            netProfitLoss: totalRevenue - totalExpenses
        },
        dailySeries,
        expenseByCategory,
        eventPnL,
        eventsList: dropdownEvents
    });
});

// ---------- CSV / Excel Exports ----------
exports.exportAttendeesCsv = catchAsync(async (req, res, next) => {
    const { eventId, sessionId, ticketStatus } = req.query;

    let resolvedEventId = eventId || null;
    if (sessionId) {
        if (!isValidId(sessionId)) return next(new AppError('Invalid sessionId', 400));
        const sess = await EventSession.findById(sessionId).select('event').lean();
        if (!sess) return next(new AppError('Session not found', 404));
        resolvedEventId = String(sess.event);
    }

    const eventScope = await resolveScopedEventFilter(req.user, resolvedEventId);
    const filter = { isDeleted: false };
    if (eventScope !== undefined) filter.event = eventScope;
    if (sessionId) filter.eventSession = new mongoose.Types.ObjectId(sessionId);
    if (ticketStatus && ticketStatus !== 'all') filter.ticketStatus = ticketStatus;

    const bookings = await TicketBooking.find(filter)
        .populate('event', 'title')
        .populate('eventSession', 'specialNameOfDay date startTime endTime')
        .populate('user', 'name email phone')
        .sort({ createdAt: -1 })
        .lean();

    const rows = [];
    bookings.forEach((b) => {
        if (Array.isArray(b.tickets) && b.tickets.length > 0) {
            b.tickets.forEach((t, idx) => {
                const lastScan = t.scanHistory?.length ? t.scanHistory[t.scanHistory.length - 1] : null;
                const guest = b.attendeeDetails?.[idx] || b.attendeeDetails?.[0];
                rows.push({
                    ticketId: t.ticketId,
                    bookingId: String(b._id),
                    eventTitle: b.event?.title || '',
                    sessionName: b.eventSession?.specialNameOfDay || '',
                    sessionDate: b.eventSession?.date ? formatDateKey(b.eventSession.date) : '',
                    tierName: t.tierName || b.tierName || (b.validForAllDays ? 'Season Pass' : 'Standard'),
                    attendeeName: t.attendeeName || guest?.name || b.user?.name || '',
                    attendeePhone: guest?.phone || b.user?.phone || '',
                    buyerName: b.user?.name || '',
                    buyerEmail: b.user?.email || '',
                    paymentStatus: b.paymentStatus,
                    ticketStatus: b.ticketStatus,
                    totalAmount: b.totalAmount || 0,
                    checkedIn: (t.scanned || (t.scanHistory && t.scanHistory.length > 0)) ? 'Yes' : 'No',
                    checkedInAt: lastScan?.scannedAt ? new Date(lastScan.scannedAt).toLocaleString('en-IN') : '',
                    gate: lastScan?.gate || '',
                    bookedAt: b.createdAt ? new Date(b.createdAt).toLocaleString('en-IN') : ''
                });
            });
        } else {
            const guest = b.attendeeDetails?.[0];
            rows.push({
                ticketId: 'PENDING',
                bookingId: String(b._id),
                eventTitle: b.event?.title || '',
                sessionName: b.eventSession?.specialNameOfDay || '',
                sessionDate: b.eventSession?.date ? formatDateKey(b.eventSession.date) : '',
                tierName: b.tierName || (b.validForAllDays ? 'Season Pass' : 'Standard'),
                attendeeName: guest?.name || b.user?.name || '',
                attendeePhone: guest?.phone || b.user?.phone || '',
                buyerName: b.user?.name || '',
                buyerEmail: b.user?.email || '',
                paymentStatus: b.paymentStatus,
                ticketStatus: b.ticketStatus,
                totalAmount: b.totalAmount || 0,
                checkedIn: 'No',
                checkedInAt: '',
                gate: '',
                bookedAt: b.createdAt ? new Date(b.createdAt).toLocaleString('en-IN') : ''
            });
        }
    });

    const columns = [
        { label: 'Ticket ID', key: 'ticketId' },
        { label: 'Booking ID', key: 'bookingId' },
        { label: 'Event', key: 'eventTitle' },
        { label: 'Session', key: 'sessionName' },
        { label: 'Session Date', key: 'sessionDate' },
        { label: 'Tier / Pass', key: 'tierName' },
        { label: 'Attendee Name', key: 'attendeeName' },
        { label: 'Attendee Phone', key: 'attendeePhone' },
        { label: 'Buyer Name', key: 'buyerName' },
        { label: 'Buyer Email', key: 'buyerEmail' },
        { label: 'Payment Status', key: 'paymentStatus' },
        { label: 'Ticket Status', key: 'ticketStatus' },
        { label: 'Order Amount', key: 'totalAmount' },
        { label: 'Checked In', key: 'checkedIn' },
        { label: 'Checked In At', key: 'checkedInAt' },
        { label: 'Gate', key: 'gate' },
        { label: 'Booked At', key: 'bookedAt' }
    ];

    return sendCsvResponse(res, `attendees-${formatDateKey(new Date())}.csv`, columns, rows);
});

exports.exportPaymentsCsv = catchAsync(async (req, res, next) => {
    const { eventId, paymentStatus } = req.query;
    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);

    const filter = { isDeleted: false };
    if (eventScope !== undefined) filter.event = eventScope;
    if (paymentStatus && paymentStatus !== 'all') filter.paymentStatus = paymentStatus;

    const bookings = await TicketBooking.find(filter)
        .populate('event', 'title')
        .populate('eventSession', 'specialNameOfDay date')
        .populate('user', 'name email phone')
        .sort({ createdAt: -1 })
        .lean();

    const columns = [
        { label: 'Booking ID', value: (r) => String(r._id) },
        { label: 'Created Date', value: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleString('en-IN') : '') },
        { label: 'Event', value: (r) => r.event?.title || '' },
        { label: 'Session', value: (r) => r.eventSession?.specialNameOfDay || '' },
        { label: 'Buyer Name', value: (r) => r.user?.name || r.attendeeDetails?.[0]?.name || '' },
        { label: 'Buyer Email', value: (r) => r.user?.email || '' },
        { label: 'Buyer Phone', value: (r) => r.user?.phone || r.attendeeDetails?.[0]?.phone || '' },
        { label: 'Quantity', value: (r) => r.quantity || 0 },
        { label: 'Tier / Pass', value: (r) => r.tierName || (r.validForAllDays ? 'Season Pass' : 'Standard') },
        { label: 'Ticket Subtotal', value: (r) => r.ticketSubtotal || 0 },
        { label: 'Discount Amount', value: (r) => r.discountAmount || 0 },
        { label: 'Coupon Code', value: (r) => r.couponCode || '' },
        { label: 'Platform Fee', value: (r) => r.platformFee || 0 },
        { label: 'Total Paid', value: (r) => r.totalAmount || 0 },
        { label: 'Currency', value: (r) => r.currency || 'INR' },
        { label: 'Payment Method', value: (r) => r.paymentMethod || '' },
        { label: 'Payment Status', value: (r) => r.paymentStatus || '' },
        { label: 'Ticket Status', value: (r) => r.ticketStatus || '' },
        { label: 'Razorpay Payment ID', value: (r) => r.razorpayPaymentId || '' }
    ];

    return sendCsvResponse(res, `payments-report-${formatDateKey(new Date())}.csv`, columns, bookings);
});

exports.exportExpensesCsv = catchAsync(async (req, res, next) => {
    const { eventId } = req.query;
    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);

    const filter = { isDeleted: false };
    if (eventScope !== undefined) filter.event = eventScope;

    const expenses = await Expense.find(filter)
        .populate('event', 'title')
        .sort({ expenseDate: -1 })
        .lean();

    const columns = [
        { label: 'Date', value: (r) => (r.expenseDate ? formatDateKey(r.expenseDate) : '') },
        { label: 'Event', value: (r) => r.event?.title || '' },
        { label: 'Expense Title', value: (r) => r.title || '' },
        { label: 'Category', value: (r) => r.category || '' },
        { label: 'Total Amount', value: (r) => r.amount || 0 },
        { label: 'Paid Amount', value: (r) => r.paidAmount || 0 },
        { label: 'Pending Balance', value: (r) => Math.max(0, Number(r.amount || 0) - Number(r.paidAmount || 0)) },
        { label: 'Payment Status', value: (r) => r.paymentStatus || '' },
        { label: 'Payment Method', value: (r) => r.paymentMethod || '' },
        { label: 'Notes', value: (r) => r.notes || '' }
    ];

    return sendCsvResponse(res, `expenses-report-${formatDateKey(new Date())}.csv`, columns, expenses);
});

exports.exportScansCsv = catchAsync(async (req, res, next) => {
    const { eventId, gatekeeperId, result } = req.query;
    const filter = { isDeleted: false };

    if (req.user?.role === 'gatekeeper') {
        filter.gatekeeper = req.user._id;
    } else if (gatekeeperId && isValidId(gatekeeperId)) {
        filter.gatekeeper = gatekeeperId;
    }

    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);
    if (eventScope !== undefined) filter.event = eventScope;
    if (result && result !== 'all') filter.result = result;

    const scans = await GatekeeperScan.find(filter)
        .populate('event', 'title')
        .populate('eventSession', 'specialNameOfDay date')
        .populate('gatekeeper', 'name email')
        .sort({ scannedAt: -1 })
        .lean();

    const columns = [
        { label: 'Ticket ID', value: (r) => r.ticketId || '' },
        { label: 'Attendee Name', value: (r) => r.attendeeName || '' },
        { label: 'Result', value: (r) => r.result || '' },
        { label: 'Event', value: (r) => r.event?.title || '' },
        { label: 'Session', value: (r) => r.eventSession?.specialNameOfDay || '' },
        { label: 'Gate', value: (r) => r.gate || 'Main Gate' },
        { label: 'Gatekeeper', value: (r) => r.gatekeeper?.name || '' },
        { label: 'Scanned At', value: (r) => (r.scannedAt ? new Date(r.scannedAt).toLocaleString('en-IN') : '') },
        { label: 'Notes', value: (r) => r.notes || '' }
    ];

    return sendCsvResponse(res, `checkin-scans-${formatDateKey(new Date())}.csv`, columns, scans);
});
