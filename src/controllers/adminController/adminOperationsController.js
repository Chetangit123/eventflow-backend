const mongoose = require('mongoose');
const Event = require('../../models/Event');
const EventSession = require('../../models/EventSession');
const EventVendor = require('../../models/EventVendor');
const Expense = require('../../models/Expense');
const EventTask = require('../../models/EventTask');
const TicketBooking = require('../../models/TicketBooking');
const AppError = require('../../utils/AppError');
const catchAsync = require('../../utils/catchAsync');
const { successRes } = require('../../utils/responseFormatter');
const { isValidId } = require('../../utils/helper');
const { assertEventAccess } = require('../../helper/scopeHelper');
const ENVIRONMENT = require('../../config/env');

exports.uploadOperationAsset = catchAsync(async (req, res, next) => {
    const file = req.file;
    if (!file) return next(new AppError('No file uploaded', 400));
    const fileUrl = `${ENVIRONMENT.IMAGE_FILE_PATH}/operations/${file.filename}`;
    return successRes(res, 201, true, 'File uploaded successfully', {
        originalName: file.originalname,
        fileName: file.filename,
        mimeType: file.mimetype,
        size: file.size,
        url: fileUrl
    });
});

exports.getEventOperationsOverview = catchAsync(async (req, res, next) => {
    const { eventId } = req.query;
    await assertEventAccess(req.user, eventId);

    const event = await Event.findOne({ _id: eventId, isDeleted: false })
        .populate('category', 'name slug color')
        .lean();
    if (!event) return next(new AppError('Event not found', 404));

    const evObjId = new mongoose.Types.ObjectId(eventId);

    const [sessions, expenses, eventVendors, tasks, revenueAgg] = await Promise.all([
        EventSession.find({ event: evObjId, isDeleted: false }).sort({ date: 1, sessionOrder: 1 }).lean(),
        Expense.find({ event: evObjId, isDeleted: false }).sort({ expenseDate: -1, createdAt: -1 }).lean(),
        EventVendor.find({ event: evObjId, isDeleted: false })
            .populate('vendor', 'name companyName category contactPerson phone email city')
            .sort({ createdAt: -1 })
            .lean(),
        EventTask.find({ event: evObjId, isDeleted: false })
            .populate('assignedToUser', 'name email role')
            .sort({ status: 1, dueDate: 1, createdAt: -1 })
            .lean(),
        TicketBooking.aggregate([
            {
                $match: {
                    event: evObjId,
                    isDeleted: false,
                    paymentStatus: 'paid',
                    ticketStatus: { $ne: 'cancelled' }
                }
            },
            {
                $project: {
                    totalAmount: { $ifNull: ['$totalAmount', 0] },
                    ticketSubtotal: { $ifNull: ['$ticketSubtotal', 0] },
                    discountAmount: { $ifNull: ['$discountAmount', 0] },
                    platformFee: { $ifNull: ['$platformFee', 0] },
                    qty: { $cond: [{ $gt: [{ $size: { $ifNull: ['$tickets', []] } }, 0] }, { $size: '$tickets' }, '$quantity'] }
                }
            },
            {
                $group: {
                    _id: null,
                    grossRevenue: { $sum: '$totalAmount' },
                    ticketSubtotal: { $sum: '$ticketSubtotal' },
                    discountTotal: { $sum: '$discountAmount' },
                    platformFees: { $sum: '$platformFee' },
                    ticketsSold: { $sum: '$qty' },
                    bookingsCount: { $sum: 1 }
                }
            }
        ])
    ]);

    const rev = revenueAgg[0] || {
        grossRevenue: 0,
        ticketSubtotal: 0,
        discountTotal: 0,
        platformFees: 0,
        ticketsSold: 0,
        bookingsCount: 0
    };

    const totalExpensesAmount = expenses.reduce((sum, ex) => sum + Number(ex.amount || 0), 0);
    const totalExpensesPaid = expenses.reduce((sum, ex) => sum + Number(ex.paidAmount || 0), 0);
    const totalExpensesPending = Math.max(0, totalExpensesAmount - totalExpensesPaid);

    const activeVendors = eventVendors.filter((v) => v.status !== 'cancelled');
    const vendorCommitted = activeVendors.reduce((sum, v) => sum + Number(v.contractAmount || 0), 0);
    const vendorPaid = activeVendors.reduce((sum, v) => sum + Number(v.advancePaid || 0), 0);
    const vendorPending = activeVendors.reduce((sum, v) => sum + Number(v.pendingBalance || 0), 0);

    const budgetAmount = Number(event.budgetAmount || 0);
    const budgetRemaining = budgetAmount - totalExpensesAmount;
    const netProfitLoss = Number(rev.grossRevenue || 0) - totalExpensesAmount;
    const cashProfitLoss = Number(rev.grossRevenue || 0) - totalExpensesPaid;

    const lineup = [...(event.lineup || [])].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const sponsors = [...(event.sponsors || [])].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));

    return successRes(res, 200, true, 'Event operations fetched successfully', {
        event: {
            ...event,
            sessions,
            lineup,
            sponsors
        },
        financials: {
            budgetAmount,
            budgetRemaining,
            grossRevenue: rev.grossRevenue,
            netTicketSales: Math.max(0, rev.ticketSubtotal - rev.discountTotal),
            platformFees: rev.platformFees,
            discountTotal: rev.discountTotal,
            ticketsSold: rev.ticketsSold,
            bookingsCount: rev.bookingsCount,
            totalExpensesAmount,
            totalExpensesPaid,
            totalExpensesPending,
            netProfitLoss,
            cashProfitLoss,
            vendorCommitted,
            vendorPaid,
            vendorPending
        },
        expenses,
        eventVendors,
        lineup,
        sponsors,
        tasks
    });
});

exports.updateEventBudget = catchAsync(async (req, res, next) => {
    const { eventId, budgetAmount } = req.body;
    await assertEventAccess(req.user, eventId);

    const budget = Math.max(0, Number(budgetAmount) || 0);
    const updated = await Event.findOneAndUpdate(
        { _id: eventId, isDeleted: false },
        { $set: { budgetAmount: budget } },
        { new: true }
    ).select('_id title budgetAmount');

    if (!updated) return next(new AppError('Event not found', 404));
    return successRes(res, 200, true, 'Event budget updated successfully', updated);
});

// ---------- Expenses ----------
exports.createExpense = catchAsync(async (req, res, next) => {
    const { eventId, title, category, amount, paidAmount, paymentMethod, expenseDate, receiptUrl, notes } = req.body;
    await assertEventAccess(req.user, eventId);

    if (!title || !String(title).trim()) {
        return next(new AppError('Expense title is required', 400));
    }

    const expense = await Expense.create({
        event: eventId,
        title: String(title).trim(),
        category: category || 'Other',
        amount: Math.max(0, Number(amount) || 0),
        paidAmount: Math.max(0, Number(paidAmount) || 0),
        paymentMethod: paymentMethod || 'bank_transfer',
        expenseDate: expenseDate || new Date(),
        receiptUrl: receiptUrl || '',
        notes: notes || '',
        createdBy: req.user._id
    });

    return successRes(res, 201, true, 'Expense logged successfully', expense);
});

exports.updateExpense = catchAsync(async (req, res, next) => {
    const { expenseId, title, category, amount, paidAmount, paymentMethod, expenseDate, receiptUrl, notes } = req.body;
    if (!expenseId || !isValidId(expenseId)) {
        return next(new AppError('Valid expenseId is required', 400));
    }

    const expense = await Expense.findOne({ _id: expenseId, isDeleted: false });
    if (!expense) return next(new AppError('Expense not found', 404));
    await assertEventAccess(req.user, expense.event);

    if (title !== undefined) expense.title = String(title).trim();
    if (category) expense.category = category;
    if (amount !== undefined) expense.amount = Math.max(0, Number(amount) || 0);
    if (paidAmount !== undefined) expense.paidAmount = Math.max(0, Number(paidAmount) || 0);
    if (paymentMethod) expense.paymentMethod = paymentMethod;
    if (expenseDate) expense.expenseDate = expenseDate;
    if (receiptUrl !== undefined) expense.receiptUrl = receiptUrl;
    if (notes !== undefined) expense.notes = notes;

    await expense.save();

    // Sync linked EventVendor if this expense corresponds to a vendor contract
    if (expense.eventVendor) {
        const linkedVendor = await EventVendor.findOne({ _id: expense.eventVendor, isDeleted: false });
        if (linkedVendor) {
            linkedVendor.contractAmount = expense.amount;
            linkedVendor.advancePaid = expense.paidAmount;
            await linkedVendor.save();
        }
    }

    return successRes(res, 200, true, 'Expense updated successfully', expense);
});

exports.deleteExpense = catchAsync(async (req, res, next) => {
    const { expenseId } = req.body;
    if (!expenseId || !isValidId(expenseId)) {
        return next(new AppError('Valid expenseId is required', 400));
    }

    const expense = await Expense.findOne({ _id: expenseId, isDeleted: false });
    if (!expense) return next(new AppError('Expense not found', 404));
    await assertEventAccess(req.user, expense.event);

    expense.isDeleted = true;
    expense.deletedAt = new Date();
    await expense.save();

    return successRes(res, 200, true, 'Expense deleted successfully', null);
});

// ---------- Artist / Speaker Lineup ----------
exports.upsertLineupItem = catchAsync(async (req, res, next) => {
    const { eventId, itemId, name, role, bio, photo, stage, sessionDay, startTime, endTime, sortOrder } = req.body;
    await assertEventAccess(req.user, eventId);

    if (!name || !String(name).trim()) {
        return next(new AppError('Performer / speaker name is required', 400));
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) return next(new AppError('Event not found', 404));

    if (itemId && isValidId(itemId)) {
        const existing = event.lineup.id(itemId);
        if (!existing) return next(new AppError('Lineup entry not found', 404));
        existing.name = String(name).trim();
        if (role !== undefined) existing.role = role;
        if (bio !== undefined) existing.bio = bio;
        if (photo !== undefined) existing.photo = photo;
        if (stage !== undefined) existing.stage = stage;
        if (sessionDay !== undefined) existing.sessionDay = sessionDay;
        if (startTime !== undefined) existing.startTime = startTime;
        if (endTime !== undefined) existing.endTime = endTime;
        if (sortOrder !== undefined) existing.sortOrder = Number(sortOrder) || 0;
    } else {
        event.lineup.push({
            name: String(name).trim(),
            role: role || '',
            bio: bio || '',
            photo: photo || '',
            stage: stage || '',
            sessionDay: sessionDay || '',
            startTime: startTime || '',
            endTime: endTime || '',
            sortOrder: sortOrder !== undefined ? Number(sortOrder) : event.lineup.length
        });
    }

    await event.save();
    return successRes(res, 200, true, 'Lineup updated successfully', event.lineup);
});

exports.deleteLineupItem = catchAsync(async (req, res, next) => {
    const { eventId, itemId } = req.body;
    await assertEventAccess(req.user, eventId);
    if (!itemId || !isValidId(itemId)) return next(new AppError('Valid itemId is required', 400));

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) return next(new AppError('Event not found', 404));

    event.lineup = event.lineup.filter((item) => String(item._id) !== String(itemId));
    await event.save();
    return successRes(res, 200, true, 'Lineup item removed', event.lineup);
});

// ---------- Sponsors & Stalls ----------
exports.upsertSponsorItem = catchAsync(async (req, res, next) => {
    const { eventId, itemId, name, tier, logo, website, stallNumber, description, sortOrder } = req.body;
    await assertEventAccess(req.user, eventId);

    if (!name || !String(name).trim()) {
        return next(new AppError('Sponsor / stall name is required', 400));
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) return next(new AppError('Event not found', 404));

    if (itemId && isValidId(itemId)) {
        const existing = event.sponsors.id(itemId);
        if (!existing) return next(new AppError('Sponsor entry not found', 404));
        existing.name = String(name).trim();
        if (tier) existing.tier = tier;
        if (logo !== undefined) existing.logo = logo;
        if (website !== undefined) existing.website = website;
        if (stallNumber !== undefined) existing.stallNumber = stallNumber;
        if (description !== undefined) existing.description = description;
        if (sortOrder !== undefined) existing.sortOrder = Number(sortOrder) || 0;
    } else {
        event.sponsors.push({
            name: String(name).trim(),
            tier: tier || 'Partner',
            logo: logo || '',
            website: website || '',
            stallNumber: stallNumber || '',
            description: description || '',
            sortOrder: sortOrder !== undefined ? Number(sortOrder) : event.sponsors.length
        });
    }

    await event.save();
    return successRes(res, 200, true, 'Sponsors & stalls updated successfully', event.sponsors);
});

exports.deleteSponsorItem = catchAsync(async (req, res, next) => {
    const { eventId, itemId } = req.body;
    await assertEventAccess(req.user, eventId);
    if (!itemId || !isValidId(itemId)) return next(new AppError('Valid itemId is required', 400));

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) return next(new AppError('Event not found', 404));

    event.sponsors = event.sponsors.filter((item) => String(item._id) !== String(itemId));
    await event.save();
    return successRes(res, 200, true, 'Sponsor removed', event.sponsors);
});

// ---------- Prep Task Checklist ----------
exports.createEventTask = catchAsync(async (req, res, next) => {
    const { eventId, title, description, category, priority, status, assignedToName, assignedToUser, dueDate } = req.body;
    await assertEventAccess(req.user, eventId);

    if (!title || !String(title).trim()) {
        return next(new AppError('Task title is required', 400));
    }

    const task = await EventTask.create({
        event: eventId,
        title: String(title).trim(),
        description: description || '',
        category: category || 'General',
        priority: priority || 'medium',
        status: status || 'todo',
        assignedToName: assignedToName || '',
        assignedToUser: assignedToUser && isValidId(assignedToUser) ? assignedToUser : null,
        dueDate: dueDate || null,
        createdBy: req.user._id
    });

    return successRes(res, 201, true, 'Task created successfully', task);
});

exports.updateEventTask = catchAsync(async (req, res, next) => {
    const { taskId, title, description, category, priority, status, assignedToName, assignedToUser, dueDate } = req.body;
    if (!taskId || !isValidId(taskId)) return next(new AppError('Valid taskId is required', 400));

    const task = await EventTask.findOne({ _id: taskId, isDeleted: false });
    if (!task) return next(new AppError('Task not found', 404));
    await assertEventAccess(req.user, task.event);

    if (title !== undefined) task.title = String(title).trim();
    if (description !== undefined) task.description = description;
    if (category !== undefined) task.category = category;
    if (priority) task.priority = priority;
    if (status) task.status = status;
    if (assignedToName !== undefined) task.assignedToName = assignedToName;
    if (assignedToUser !== undefined) {
        task.assignedToUser = assignedToUser && isValidId(assignedToUser) ? assignedToUser : null;
    }
    if (dueDate !== undefined) task.dueDate = dueDate || null;

    await task.save();
    return successRes(res, 200, true, 'Task updated successfully', task);
});

exports.deleteEventTask = catchAsync(async (req, res, next) => {
    const { taskId } = req.body;
    if (!taskId || !isValidId(taskId)) return next(new AppError('Valid taskId is required', 400));

    const task = await EventTask.findOne({ _id: taskId, isDeleted: false });
    if (!task) return next(new AppError('Task not found', 404));
    await assertEventAccess(req.user, task.event);

    task.isDeleted = true;
    task.deletedAt = new Date();
    await task.save();

    return successRes(res, 200, true, 'Task deleted successfully', null);
});
