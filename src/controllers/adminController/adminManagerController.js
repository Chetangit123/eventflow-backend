const QueryBuilder = require("../../services/queryBuilder");
const User = require("../../models/User");
const Event = require("../../models/Event");
const AppError = require("../../utils/AppError");
const { successRes } = require("../../utils/responseFormatter");
const sendMail = require("../../utils/sendMail");
const welcomeEventManager = require("../../emailTemplates/welcomeEventManager");
const catchAsync = require("../../utils/catchAsync");
const { isValidId } = require("../../utils/helper");

async function syncManagerAssignedEvents(managerId, eventIds = []) {
    const validIds = [...new Set((Array.isArray(eventIds) ? eventIds : []).filter((id) => isValidId(id)).map(String))];
    await Event.updateMany(
        { assignedManagers: managerId, _id: { $nin: validIds }, isDeleted: false },
        { $pull: { assignedManagers: managerId } }
    );
    if (validIds.length > 0) {
        await Event.updateMany(
            { _id: { $in: validIds }, isDeleted: false },
            { $addToSet: { assignedManagers: managerId } }
        );
    }
    return validIds;
}

exports.createEventManager = catchAsync(async (req, res, next) => {
    const { name, email, password, phone, assignedEvents = [] } = req.body;

    if (!email || !password) {
        return next(new AppError("Email and password are required", 400));
    }

    const qb = new QueryBuilder(User);
    const existingUser = await qb.findOne({ email }).exec();
    if (existingUser) {
        return next(new AppError("User with this email already exists", 400));
    }

    const validEventIds = [...new Set((Array.isArray(assignedEvents) ? assignedEvents : []).filter((id) => isValidId(id)))];

    const newUser = await new QueryBuilder(User)
        .create({
            name,
            email,
            passwordHash: password,
            phone,
            role: "event_manager",
            assignedEvents: validEventIds,
            isVerified: true,
            createdBy: req.user?._id
        })
        .exec();

    if (validEventIds.length > 0) {
        await syncManagerAssignedEvents(newUser._id, validEventIds);
    }

    const populated = await User.findById(newUser._id)
        .populate("assignedEvents", "title startDate endDate")
        .lean();

    let template = welcomeEventManager({ name, email, password, role: "event_manager" });
    sendMail({
        to: email,
        subject: "Welcome to the Event Management Team 🎉",
        template: template
    });

    return successRes(res, 201, true, "Event manager created successfully", populated || newUser);
});

exports.getAllEventManagers = catchAsync(async (req, res, next) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;

    const filter = { role: "event_manager", isDeleted: false };
    const totalDocument = await User.countDocuments(filter);
    const eventManagers = await User.find(filter)
        .populate("assignedEvents", "title startDate endDate")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();

    const totalPages = Math.ceil(totalDocument / limit) || 1;

    return successRes(res, 200, true, "Event managers retrieved successfully", {
        data: eventManagers,
        totalDocument,
        totalPages,
        pageNo: page,
        limit
    });
});

exports.getEventManager = catchAsync(async (req, res, next) => {
    const { managerId } = req.query;
    const eventManager = await User.findOne({ _id: managerId, role: "event_manager", isDeleted: false })
        .populate("assignedEvents", "title startDate endDate")
        .lean();
    if (!eventManager) {
        return next(new AppError("Event manager not found", 404));
    }
    return successRes(res, 200, true, "Event manager retrieved successfully", eventManager);
});

exports.blockUnblockManager = catchAsync(async (req, res, next) => {
    const { managerId } = req.body;
    const qb = new QueryBuilder(User);
    const eventManager = await qb.findOne({ _id: managerId, role: "event_manager" }).exec();
    if (!eventManager) {
        return next(new AppError("Event manager not found", 404));
    }
    eventManager.isBlocked = !eventManager.isBlocked;
    await eventManager.save();
    return successRes(res, 200, true, "Event manager updated successfully", eventManager);
});

exports.updateManagerProfile = catchAsync(async (req, res, next) => {
    const { name, email, phone, managerId, assignedEvents } = req.body;
    const qb = new QueryBuilder(User);
    const eventManager = await qb.findOne({ _id: managerId, role: "event_manager" }).exec();
    if (!eventManager) {
        return next(new AppError("Event manager not found", 404));
    }
    if (eventManager.isBlocked) return next(new AppError("This account is blocked", 401));

    if (name !== undefined) eventManager.name = name;
    if (email !== undefined) eventManager.email = email;
    if (phone !== undefined) eventManager.phone = phone;
    if (assignedEvents !== undefined) {
        const validIds = await syncManagerAssignedEvents(eventManager._id, assignedEvents);
        eventManager.assignedEvents = validIds;
    }

    await eventManager.save();
    const populated = await User.findById(eventManager._id)
        .populate("assignedEvents", "title startDate endDate")
        .lean();

    return successRes(res, 200, true, "Event manager updated successfully", populated || eventManager);
});

exports.deleteEventManager = catchAsync(async (req, res, next) => {
    const managerId = req?.body?.managerId;
    if (!managerId) return next(new AppError("Manager id is required", 400));
    const qb = new QueryBuilder(User);
    const eventManager = await qb.findOne({ _id: managerId, role: "event_manager" }).exec();
    if (!eventManager) {
        return next(new AppError("Event manager not found", 404));
    }
    eventManager.isDeleted = true;
    eventManager.deletedAt = Date.now();
    await eventManager.save();
    await syncManagerAssignedEvents(eventManager._id, []);
    return successRes(res, 200, true, "Event manager deleted successfully", eventManager);
});

exports.searchEventManager = catchAsync(async (req, res, next) => {
    const { search = "" } = req.query;
    const regex = new RegExp(search.trim(), "i");
    const eventManagers = await User.find({
        role: "event_manager",
        isDeleted: false,
        $or: [{ name: regex }, { email: regex }, { phone: regex }]
    })
        .populate("assignedEvents", "title startDate endDate")
        .sort({ createdAt: -1 })
        .lean();
    return successRes(res, 200, true, "Event managers retrieved successfully", eventManagers);
});
