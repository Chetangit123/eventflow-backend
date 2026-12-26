const AppError = require("../../utils/AppError");
const { successRes } = require("../../utils/responseFormatter");
const catchAsync = require("../../utils/catchAsync");
const SuperAdminServices = require("../../services/superAdminServices");
const User = require("../../models/User");
const { isValidId } = require("../../utils/helper");
const { assertEventAccess, getAccessibleEventIds } = require("../../helper/scopeHelper");

async function getGatekeeperListFilter(reqUser) {
    const filter = { role: "gatekeeper", isDeleted: false };
    if (reqUser.role === "event_manager") {
        const accessibleIds = await getAccessibleEventIds(reqUser);
        filter.$or = [
            { createdBy: reqUser._id },
            ...(accessibleIds && accessibleIds.length ? [{ assignedEvents: { $in: accessibleIds } }] : [])
        ];
    }
    return filter;
}

async function assertGatekeeperOwnership(reqUser, gatekeeper) {
    if (reqUser.role === "superadmin") return true;
    if (reqUser.role === "event_manager") {
        if (String(gatekeeper.createdBy) === String(reqUser._id)) return true;
        const accessible = await getAccessibleEventIds(reqUser);
        const gkEvents = gatekeeper.assignedEvents || [];
        const overlaps = accessible && gkEvents.some((evId) => accessible.some((accId) => String(accId) === String(evId)));
        if (overlaps) return true;
    }
    throw new AppError("You do not have permission to manage this gatekeeper", 403);
}

exports.createGatekeeper = catchAsync(async (req, res, next) => {
    let creatorId = req.user._id;
    const { name, email, password, phone, assignedEvents = [], assignedGate = "Main Gate" } = req.body;

    if (!email || !password || !phone || !name) {
        return next(new AppError("Email, Password, Phone, and Name are required", 400));
    }

    const validEventIds = [...new Set((Array.isArray(assignedEvents) ? assignedEvents : []).filter((id) => isValidId(id)))];
    if (req.user.role === "event_manager") {
        for (const evId of validEventIds) {
            await assertEventAccess(req.user, evId);
        }
    }

    let newUser = await SuperAdminServices.createGatekeeper({
        name,
        email,
        phone,
        password,
        creatorId,
        assignedEvents: validEventIds,
        assignedGate
    });

    return successRes(res, 201, true, "Gatekeeper created successfully", newUser);
});

exports.getAllGatekeepers = catchAsync(async (req, res, next) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;

    const filter = await getGatekeeperListFilter(req.user);
    const totalDocument = await User.countDocuments(filter);
    const gatekeepers = await User.find(filter)
        .populate("assignedEvents", "title startDate endDate")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();

    const totalPages = Math.ceil(totalDocument / limit) || 1;

    return successRes(res, 200, true, "Gatekeepers retrieved successfully", {
        data: gatekeepers,
        totalDocument,
        totalPages,
        pageNo: page,
        limit
    });
});

exports.getGatekeeper = catchAsync(async (req, res, next) => {
    const { gatekeeperId } = req.query;
    const gatekeeper = await User.findOne({ _id: gatekeeperId, role: "gatekeeper", isDeleted: false })
        .populate("assignedEvents", "title startDate endDate")
        .lean();
    if (!gatekeeper) {
        return next(new AppError("Gatekeeper not found", 404));
    }
    await assertGatekeeperOwnership(req.user, gatekeeper);
    return successRes(res, 200, true, "Gatekeeper retrieved successfully", gatekeeper);
});

exports.blockUnblockGatekeeper = catchAsync(async (req, res, next) => {
    const { gatekeeperId } = req.body;
    const gatekeeper = await User.findOne({ _id: gatekeeperId, role: "gatekeeper", isDeleted: false });
    if (!gatekeeper) {
        return next(new AppError("Gatekeeper not found", 404));
    }
    await assertGatekeeperOwnership(req.user, gatekeeper);
    gatekeeper.isBlocked = !gatekeeper.isBlocked;
    await gatekeeper.save();
    return successRes(res, 200, true, "Gatekeeper updated successfully", gatekeeper);
});

exports.updateGatekeeperProfile = catchAsync(async (req, res, next) => {
    const { name, email, phone, gatekeeperId, assignedEvents, assignedGate } = req.body;
    const gatekeeper = await User.findOne({ _id: gatekeeperId, role: "gatekeeper", isDeleted: false });
    if (!gatekeeper) {
        return next(new AppError("Gatekeeper not found", 404));
    }
    await assertGatekeeperOwnership(req.user, gatekeeper);
    if (gatekeeper.isBlocked) return next(new AppError("This account is blocked", 401));

    if (name !== undefined) gatekeeper.name = name;
    if (email !== undefined) gatekeeper.email = email;
    if (phone !== undefined) gatekeeper.phone = phone;
    if (assignedGate !== undefined) gatekeeper.assignedGate = assignedGate || "Main Gate";

    if (assignedEvents !== undefined) {
        const validEventIds = [...new Set((Array.isArray(assignedEvents) ? assignedEvents : []).filter((id) => isValidId(id)))];
        if (req.user.role === "event_manager") {
            for (const evId of validEventIds) {
                await assertEventAccess(req.user, evId);
            }
        }
        gatekeeper.assignedEvents = validEventIds;
    }

    await gatekeeper.save();
    const populated = await User.findById(gatekeeper._id)
        .populate("assignedEvents", "title startDate endDate")
        .lean();

    return successRes(res, 200, true, "Gatekeeper updated successfully", populated || gatekeeper);
});

exports.deleteGatekeeper = catchAsync(async (req, res, next) => {
    const gatekeeperId = req?.body?.gatekeeperId;
    if (!gatekeeperId) return next(new AppError("Gatekeeper id is required", 400));
    const gatekeeper = await User.findOne({ _id: gatekeeperId, role: "gatekeeper", isDeleted: false });
    if (!gatekeeper) {
        return next(new AppError("Gatekeeper not found", 404));
    }
    await assertGatekeeperOwnership(req.user, gatekeeper);
    gatekeeper.isDeleted = true;
    gatekeeper.deletedAt = Date.now();
    await gatekeeper.save();
    return successRes(res, 200, true, "Gatekeeper deleted successfully", gatekeeper);
});

exports.searchGateKeeper = catchAsync(async (req, res, next) => {
    const { search = "" } = req.query;
    const baseFilter = await getGatekeeperListFilter(req.user);
    const regex = new RegExp(search.trim(), "i");
    const gatekeepers = await User.find({
        ...baseFilter,
        $and: [
            ...(baseFilter.$or ? [{ $or: baseFilter.$or }] : []),
            { $or: [{ name: regex }, { email: regex }, { phone: regex }, { assignedGate: regex }] }
        ]
    })
        .populate("assignedEvents", "title startDate endDate")
        .sort({ createdAt: -1 })
        .lean();
    return successRes(res, 200, true, "Gatekeepers retrieved successfully", gatekeepers);
});
