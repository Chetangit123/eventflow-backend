const Vendor = require('../../models/Vendor');
const EventVendor = require('../../models/EventVendor');
const Expense = require('../../models/Expense');
const Event = require('../../models/Event');
const AppError = require('../../utils/AppError');
const catchAsync = require('../../utils/catchAsync');
const { successRes } = require('../../utils/responseFormatter');
const { isValidId } = require('../../utils/helper');
const { assertEventAccess, resolveScopedEventFilter } = require('../../helper/scopeHelper');

async function syncVendorExpense(eventVendorDoc, vendorDoc, userId) {
    if (!eventVendorDoc.syncToExpenses || eventVendorDoc.status === 'cancelled') {
        await Expense.updateMany(
            { eventVendor: eventVendorDoc._id, isDeleted: false },
            { $set: { isDeleted: true, deletedAt: new Date() } }
        );
        return;
    }

    const vendorName = vendorDoc?.name || 'Vendor';
    const roleLabel = eventVendorDoc.serviceRole ? ` (${eventVendorDoc.serviceRole})` : '';
    const title = `Vendor: ${vendorName}${roleLabel}`;

    const existing = await Expense.findOne({ eventVendor: eventVendorDoc._id, isDeleted: false });
    if (existing) {
        existing.title = title;
        existing.amount = eventVendorDoc.contractAmount;
        existing.paidAmount = eventVendorDoc.advancePaid;
        existing.notes = eventVendorDoc.notes || existing.notes;
        await existing.save();
    } else if (eventVendorDoc.contractAmount > 0 || eventVendorDoc.advancePaid > 0) {
        await Expense.create({
            event: eventVendorDoc.event,
            eventVendor: eventVendorDoc._id,
            title,
            category: 'Vendor Payouts',
            amount: eventVendorDoc.contractAmount,
            paidAmount: eventVendorDoc.advancePaid,
            paymentMethod: 'bank_transfer',
            expenseDate: new Date(),
            notes: eventVendorDoc.notes || '',
            createdBy: userId || eventVendorDoc.createdBy
        });
    }
}

exports.createVendor = catchAsync(async (req, res, next) => {
    const {
        name,
        companyName,
        category,
        contactPerson,
        phone,
        email,
        city,
        address,
        gstNumber,
        bankDetails,
        notes,
        isActive
    } = req.body;

    if (!name || !String(name).trim()) {
        return next(new AppError('Vendor name is required', 400));
    }

    const vendor = await Vendor.create({
        name: String(name).trim(),
        companyName: companyName || '',
        category: category || 'Other',
        contactPerson: contactPerson || '',
        phone: phone || '',
        email: email || '',
        city: city || '',
        address: address || '',
        gstNumber: gstNumber || '',
        bankDetails: bankDetails || '',
        notes: notes || '',
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        createdBy: req.user._id
    });

    return successRes(res, 201, true, 'Vendor created successfully', vendor);
});

exports.getVendors = catchAsync(async (req, res, next) => {
    const { search, category, activeOnly } = req.query;
    const filter = { isDeleted: false };

    if (category && category !== 'all') {
        filter.category = category;
    }
    if (activeOnly === 'true') {
        filter.isActive = true;
    }
    if (search && search.trim()) {
        const regex = new RegExp(search.trim(), 'i');
        filter.$or = [
            { name: regex },
            { companyName: regex },
            { contactPerson: regex },
            { phone: regex },
            { city: regex }
        ];
    }

    const vendors = await Vendor.find(filter).sort({ createdAt: -1 }).lean();

    // Aggregate contract totals scoped to accessible events
    const eventScope = await resolveScopedEventFilter(req.user, null);
    const assignMatch = { isDeleted: false, status: { $ne: 'cancelled' } };
    if (eventScope !== undefined) assignMatch.event = eventScope;

    const statsAgg = await EventVendor.aggregate([
        { $match: assignMatch },
        {
            $group: {
                _id: '$vendor',
                eventsCount: { $sum: 1 },
                totalContract: { $sum: '$contractAmount' },
                totalPaid: { $sum: '$advancePaid' },
                totalPending: { $sum: '$pendingBalance' }
            }
        }
    ]);

    const statMap = new Map(statsAgg.map((s) => [String(s._id), s]));
    const enriched = vendors.map((v) => {
        const st = statMap.get(String(v._id));
        return {
            ...v,
            eventsCount: st?.eventsCount || 0,
            totalContract: st?.totalContract || 0,
            totalPaid: st?.totalPaid || 0,
            totalPending: st?.totalPending || 0
        };
    });

    return successRes(res, 200, true, 'Vendors fetched successfully', enriched);
});

exports.updateVendor = catchAsync(async (req, res, next) => {
    const { vendorId, ...updates } = req.body;
    if (!vendorId || !isValidId(vendorId)) {
        return next(new AppError('Valid vendorId is required', 400));
    }

    const vendor = await Vendor.findOne({ _id: vendorId, isDeleted: false });
    if (!vendor) return next(new AppError('Vendor not found', 404));

    const allowed = [
        'name',
        'companyName',
        'category',
        'contactPerson',
        'phone',
        'email',
        'city',
        'address',
        'gstNumber',
        'bankDetails',
        'notes',
        'isActive'
    ];
    allowed.forEach((field) => {
        if (updates[field] !== undefined) vendor[field] = updates[field];
    });

    await vendor.save();
    return successRes(res, 200, true, 'Vendor updated successfully', vendor);
});

exports.deleteVendor = catchAsync(async (req, res, next) => {
    const { vendorId } = req.body;
    if (!vendorId || !isValidId(vendorId)) {
        return next(new AppError('Valid vendorId is required', 400));
    }

    const vendor = await Vendor.findOneAndUpdate(
        { _id: vendorId, isDeleted: false },
        { $set: { isDeleted: true, deletedAt: new Date() } },
        { new: true }
    );
    if (!vendor) return next(new AppError('Vendor not found', 404));

    return successRes(res, 200, true, 'Vendor deleted successfully', null);
});

exports.getEventVendors = catchAsync(async (req, res, next) => {
    const { eventId } = req.query;
    await assertEventAccess(req.user, eventId);

    const assignments = await EventVendor.find({ event: eventId, isDeleted: false })
        .populate('vendor', 'name companyName category contactPerson phone email city')
        .sort({ createdAt: -1 })
        .lean();

    return successRes(res, 200, true, 'Event vendors fetched successfully', assignments);
});

exports.assignVendorToEvent = catchAsync(async (req, res, next) => {
    const {
        eventId,
        vendorId,
        serviceRole,
        contractAmount,
        advancePaid,
        dueDate,
        contractDocUrl,
        status,
        syncToExpenses,
        notes
    } = req.body;

    await assertEventAccess(req.user, eventId);
    if (!vendorId || !isValidId(vendorId)) {
        return next(new AppError('Valid vendorId is required', 400));
    }

    const [eventDoc, vendorDoc] = await Promise.all([
        Event.findOne({ _id: eventId, isDeleted: false }),
        Vendor.findOne({ _id: vendorId, isDeleted: false })
    ]);
    if (!eventDoc) return next(new AppError('Event not found', 404));
    if (!vendorDoc) return next(new AppError('Vendor not found', 404));

    const assignment = await EventVendor.create({
        event: eventId,
        vendor: vendorId,
        serviceRole: serviceRole || '',
        contractAmount: Number(contractAmount) || 0,
        advancePaid: Number(advancePaid) || 0,
        dueDate: dueDate || null,
        contractDocUrl: contractDocUrl || '',
        status: status || 'booked',
        syncToExpenses: syncToExpenses !== undefined ? Boolean(syncToExpenses) : true,
        notes: notes || '',
        createdBy: req.user._id
    });

    await syncVendorExpense(assignment, vendorDoc, req.user._id);

    const populated = await EventVendor.findById(assignment._id)
        .populate('vendor', 'name companyName category contactPerson phone email city')
        .lean();

    return successRes(res, 201, true, 'Vendor assigned to event', populated);
});

exports.updateEventVendor = catchAsync(async (req, res, next) => {
    const {
        assignmentId,
        serviceRole,
        contractAmount,
        advancePaid,
        dueDate,
        contractDocUrl,
        status,
        syncToExpenses,
        notes
    } = req.body;

    if (!assignmentId || !isValidId(assignmentId)) {
        return next(new AppError('Valid assignmentId is required', 400));
    }

    const assignment = await EventVendor.findOne({ _id: assignmentId, isDeleted: false }).populate('vendor');
    if (!assignment) return next(new AppError('Vendor assignment not found', 404));

    await assertEventAccess(req.user, assignment.event);

    if (serviceRole !== undefined) assignment.serviceRole = serviceRole;
    if (contractAmount !== undefined) assignment.contractAmount = Number(contractAmount) || 0;
    if (advancePaid !== undefined) assignment.advancePaid = Number(advancePaid) || 0;
    if (dueDate !== undefined) assignment.dueDate = dueDate || null;
    if (contractDocUrl !== undefined) assignment.contractDocUrl = contractDocUrl || '';
    if (status) assignment.status = status;
    if (syncToExpenses !== undefined) assignment.syncToExpenses = Boolean(syncToExpenses);
    if (notes !== undefined) assignment.notes = notes;

    await assignment.save();
    await syncVendorExpense(assignment, assignment.vendor, req.user._id);

    const populated = await EventVendor.findById(assignment._id)
        .populate('vendor', 'name companyName category contactPerson phone email city')
        .lean();

    return successRes(res, 200, true, 'Vendor contract updated successfully', populated);
});

exports.removeEventVendor = catchAsync(async (req, res, next) => {
    const { assignmentId } = req.body;
    if (!assignmentId || !isValidId(assignmentId)) {
        return next(new AppError('Valid assignmentId is required', 400));
    }

    const assignment = await EventVendor.findOne({ _id: assignmentId, isDeleted: false });
    if (!assignment) return next(new AppError('Vendor assignment not found', 404));

    await assertEventAccess(req.user, assignment.event);

    assignment.isDeleted = true;
    assignment.deletedAt = new Date();
    await assignment.save();

    await Expense.updateMany(
        { eventVendor: assignment._id, isDeleted: false },
        { $set: { isDeleted: true, deletedAt: new Date() } }
    );

    return successRes(res, 200, true, 'Vendor removed from event', null);
});
