const Waitlist = require("../../models/Waitlist");
const Inquiry = require("../../models/Inquiry");
const User = require("../../models/User");
const Event = require("../../models/Event");
const catchAsync = require("../../utils/catchAsync");
const AppError = require("../../utils/AppError");
const { successRes } = require("../../utils/responseFormatter");
const { isValidId } = require("../../utils/helper");
const { resolveScopedEventFilter, assertEventAccess } = require("../../helper/scopeHelper");

// ---------- Waitlist ----------
exports.joinWaitlist = catchAsync(async (req, res, next) => {
    const { eventId, eventSessionId, tierName, name, email, phone, quantityRequested } = req.body;
    if (!eventId || !isValidId(eventId)) return next(new AppError("Valid eventId is required", 400));
    if (!name || !email) return next(new AppError("Name and email are required", 400));

    const existing = await Waitlist.findOne({
        event: eventId,
        eventSession: eventSessionId || null,
        email: String(email).toLowerCase().trim(),
        status: "waiting"
    });

    if (existing) {
        return successRes(res, 200, true, "You are already on the waitlist for this event!", existing);
    }

    const entry = await Waitlist.create({
        event: eventId,
        eventSession: eventSessionId && isValidId(eventSessionId) ? eventSessionId : null,
        tierName: tierName || "",
        user: req.user?._id || null,
        name: String(name).trim(),
        email: String(email).toLowerCase().trim(),
        phone: String(phone || "").trim(),
        quantityRequested: Number(quantityRequested) || 1
    });

    return successRes(res, 201, true, "Joined waitlist! We will notify you if tickets open up.", entry);
});

exports.getWaitlist = catchAsync(async (req, res, next) => {
    const { eventId } = req.query;
    const filter = {};
    const eventScope = await resolveScopedEventFilter(req.user, eventId && isValidId(eventId) ? eventId : null);
    if (eventScope !== undefined) filter.event = eventScope;

    const list = await Waitlist.find(filter)
        .populate("event", "title startDate")
        .populate("eventSession", "specialNameOfDay date")
        .sort({ createdAt: -1 })
        .lean();

    return successRes(res, 200, true, "Waitlist fetched successfully", list);
});

exports.updateWaitlistStatus = catchAsync(async (req, res, next) => {
    const { waitlistId, status } = req.body;
    if (!waitlistId || !isValidId(waitlistId)) return next(new AppError("Valid waitlistId is required", 400));
    if (!["waiting", "notified", "converted"].includes(status)) return next(new AppError("Invalid status", 400));

    const existing = await Waitlist.findById(waitlistId);
    if (!existing) return next(new AppError("Waitlist entry not found", 404));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, existing.event);
    }

    existing.status = status;
    if (status === "notified") existing.notifiedAt = new Date();
    await existing.save();
    return successRes(res, 200, true, "Waitlist status updated", existing);
});

// ---------- Group / Corporate / Sponsor Inquiries ----------
exports.submitInquiry = catchAsync(async (req, res, next) => {
    const { name, email, phone, organization, eventId, inquiryType, attendeeCount, message } = req.body;
    if (!name || !email || !message) {
        return next(new AppError("Name, email, and message are required", 400));
    }

    const inquiry = await Inquiry.create({
        name: String(name).trim(),
        email: String(email).toLowerCase().trim(),
        phone: String(phone || "").trim(),
        organization: String(organization || "").trim(),
        event: eventId && isValidId(eventId) ? eventId : null,
        inquiryType: inquiryType || "group_booking",
        attendeeCount: Number(attendeeCount) || 1,
        message: String(message).trim()
    });

    return successRes(res, 201, true, "Inquiry submitted! Our event team will reach out shortly.", inquiry);
});

exports.getInquiries = catchAsync(async (req, res, next) => {
    const { status } = req.query;
    const filter = {};
    if (status && ["new", "contacted", "resolved"].includes(status)) filter.status = status;

    const inquiries = await Inquiry.find(filter)
        .populate("event", "title")
        .sort({ createdAt: -1 })
        .lean();

    return successRes(res, 200, true, "Inquiries fetched successfully", inquiries);
});

exports.updateInquiryStatus = catchAsync(async (req, res, next) => {
    const { inquiryId, status, notes } = req.body;
    if (!inquiryId || !isValidId(inquiryId)) return next(new AppError("Valid inquiryId is required", 400));

    const update = {};
    if (status && ["new", "contacted", "resolved"].includes(status)) update.status = status;
    if (notes !== undefined) update.notes = notes;

    const updated = await Inquiry.findByIdAndUpdate(inquiryId, { $set: update }, { new: true });
    if (!updated) return next(new AppError("Inquiry not found", 404));
    return successRes(res, 200, true, "Inquiry updated", updated);
});

// ---------- Saved / Bookmarked Events ----------
exports.toggleSaveEvent = catchAsync(async (req, res, next) => {
    const userId = req.user._id;
    const { eventId } = req.body;
    if (!eventId || !isValidId(eventId)) return next(new AppError("Valid eventId is required", 400));

    const user = await User.findById(userId);
    if (!user) return next(new AppError("User not found", 404));

    const exists = (user.savedEvents || []).some((id) => String(id) === String(eventId));
    if (exists) {
        user.savedEvents = user.savedEvents.filter((id) => String(id) !== String(eventId));
    } else {
        user.savedEvents.push(eventId);
    }
    await user.save();

    return successRes(res, 200, true, exists ? "Removed from saved events" : "Event saved!", {
        saved: !exists,
        savedEvents: user.savedEvents
    });
});

exports.getSavedEvents = catchAsync(async (req, res, next) => {
    const user = await User.findById(req.user._id).select("savedEvents").lean();
    const ids = user?.savedEvents || [];
    const events = await Event.find({ _id: { $in: ids }, isDeleted: false, isActive: true })
        .populate("category", "name slug color icon")
        .lean();
    return successRes(res, 200, true, "Saved events fetched", events);
});
