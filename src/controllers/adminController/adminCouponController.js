const Coupon = require("../../models/Coupon");
const catchAsync = require("../../utils/catchAsync");
const AppError = require("../../utils/AppError");
const { successRes } = require("../../utils/responseFormatter");
const { isValidId } = require("../../utils/helper");
const { assertEventAccess, getAccessibleEventIds } = require("../../helper/scopeHelper");

async function evaluateCoupon({ code, eventId, subtotal }) {
    const cleanCode = String(code || "").trim().toUpperCase();
    if (!cleanCode) return { valid: false, message: "Coupon code is required" };

    const coupon = await Coupon.findOne({ code: cleanCode, isDeleted: false, isActive: true });
    if (!coupon) return { valid: false, message: "Invalid or inactive coupon code" };

    const now = new Date();
    if (coupon.validFrom && now < new Date(coupon.validFrom)) {
        return { valid: false, message: "This coupon is not active yet" };
    }
    if (coupon.validUntil && now > new Date(coupon.validUntil)) {
        return { valid: false, message: "This coupon has expired" };
    }
    if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
        return { valid: false, message: "This coupon has reached its usage limit" };
    }
    if (coupon.event && eventId && String(coupon.event) !== String(eventId)) {
        return { valid: false, message: "This coupon is not valid for this event" };
    }
    const orderAmt = Number(subtotal || 0);
    if (orderAmt < Number(coupon.minOrderAmount || 0)) {
        return { valid: false, message: `Minimum order amount of ₹${coupon.minOrderAmount} required` };
    }

    let discountAmount = 0;
    if (coupon.discountType === "percentage") {
        discountAmount = Math.round((orderAmt * Number(coupon.discountValue)) / 100);
        if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined) {
            discountAmount = Math.min(discountAmount, Number(coupon.maxDiscountAmount));
        }
    } else {
        discountAmount = Number(coupon.discountValue);
    }

    discountAmount = Math.min(orderAmt, Math.max(0, discountAmount));

    return {
        valid: true,
        coupon,
        code: coupon.code,
        discountAmount,
        finalSubtotal: Math.max(0, orderAmt - discountAmount),
        message: `Coupon applied! You save ₹${discountAmount}`
    };
}

exports.evaluateCoupon = evaluateCoupon;

exports.validateCoupon = catchAsync(async (req, res, next) => {
    const { code, eventId, subtotal } = req.body;
    const result = await evaluateCoupon({ code, eventId, subtotal });
    if (!result.valid) {
        return next(new AppError(result.message, 400));
    }
    return successRes(res, 200, true, result.message, {
        code: result.code,
        discountType: result.coupon.discountType,
        discountValue: result.coupon.discountValue,
        maxDiscountAmount: result.coupon.maxDiscountAmount,
        minOrderAmount: result.coupon.minOrderAmount,
        discountAmount: result.discountAmount,
        finalSubtotal: result.finalSubtotal
    });
});

exports.createCoupon = catchAsync(async (req, res, next) => {
    const {
        code,
        description,
        discountType,
        discountValue,
        maxDiscountAmount,
        minOrderAmount,
        event,
        usageLimit,
        validFrom,
        validUntil,
        isActive
    } = req.body;

    const cleanCode = String(code || "").trim().toUpperCase();
    if (!cleanCode) return next(new AppError("Coupon code is required", 400));
    if (!["percentage", "flat"].includes(discountType)) {
        return next(new AppError("Discount type must be percentage or flat", 400));
    }

    if (req.user.role === "event_manager") {
        if (!event || !isValidId(event)) {
            return next(new AppError("Event Managers must scope promo codes to an assigned event", 400));
        }
        await assertEventAccess(req.user, event);
    }

    const existing = await Coupon.findOne({ code: cleanCode, isDeleted: false });
    if (existing) return next(new AppError("A coupon with this code already exists", 400));

    const coupon = await Coupon.create({
        code: cleanCode,
        description: description || "",
        discountType,
        discountValue: Number(discountValue) || 0,
        maxDiscountAmount: maxDiscountAmount !== "" && maxDiscountAmount !== null && maxDiscountAmount !== undefined ? Number(maxDiscountAmount) : null,
        minOrderAmount: Number(minOrderAmount) || 0,
        event: event && isValidId(event) ? event : null,
        usageLimit: usageLimit !== "" && usageLimit !== null && usageLimit !== undefined ? Number(usageLimit) : null,
        validFrom: validFrom || new Date(),
        validUntil: validUntil || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        createdBy: req.user._id
    });

    return successRes(res, 201, true, "Coupon created successfully", coupon);
});

exports.getCoupons = catchAsync(async (req, res, next) => {
    const filter = { isDeleted: false };
    if (req.user.role === "event_manager") {
        const accessibleIds = await getAccessibleEventIds(req.user);
        filter.$or = [
            { createdBy: req.user._id },
            ...(accessibleIds && accessibleIds.length ? [{ event: { $in: accessibleIds } }] : [])
        ];
    }

    const coupons = await Coupon.find(filter)
        .populate("event", "title")
        .sort({ createdAt: -1 })
        .lean();
    return successRes(res, 200, true, "Coupons fetched successfully", coupons);
});

exports.updateCoupon = catchAsync(async (req, res, next) => {
    const { couponId, ...updates } = req.body;
    if (!couponId || !isValidId(couponId)) return next(new AppError("Valid couponId is required", 400));

    const coupon = await Coupon.findOne({ _id: couponId, isDeleted: false });
    if (!coupon) return next(new AppError("Coupon not found", 404));

    if (req.user.role === "event_manager") {
        if (coupon.event) {
            await assertEventAccess(req.user, coupon.event);
        } else if (String(coupon.createdBy) !== String(req.user._id)) {
            return next(new AppError("You do not have permission to modify this coupon", 403));
        }
        if (updates.event) {
            await assertEventAccess(req.user, updates.event);
        }
    }

    if (updates.code) coupon.code = String(updates.code).trim().toUpperCase();
    if (updates.description !== undefined) coupon.description = updates.description;
    if (updates.discountType) coupon.discountType = updates.discountType;
    if (updates.discountValue !== undefined) coupon.discountValue = Number(updates.discountValue);
    if (updates.maxDiscountAmount !== undefined) {
        coupon.maxDiscountAmount = updates.maxDiscountAmount === "" || updates.maxDiscountAmount === null ? null : Number(updates.maxDiscountAmount);
    }
    if (updates.minOrderAmount !== undefined) coupon.minOrderAmount = Number(updates.minOrderAmount) || 0;
    if (updates.event !== undefined) coupon.event = updates.event && isValidId(updates.event) ? updates.event : null;
    if (updates.usageLimit !== undefined) {
        coupon.usageLimit = updates.usageLimit === "" || updates.usageLimit === null ? null : Number(updates.usageLimit);
    }
    if (updates.validFrom) coupon.validFrom = updates.validFrom;
    if (updates.validUntil !== undefined) coupon.validUntil = updates.validUntil || null;
    if (updates.isActive !== undefined) coupon.isActive = Boolean(updates.isActive);

    await coupon.save();
    return successRes(res, 200, true, "Coupon updated successfully", coupon);
});

exports.deleteCoupon = catchAsync(async (req, res, next) => {
    const { couponId } = req.body;
    if (!couponId || !isValidId(couponId)) return next(new AppError("Valid couponId is required", 400));

    const existing = await Coupon.findOne({ _id: couponId, isDeleted: false });
    if (!existing) return next(new AppError("Coupon not found", 404));

    if (req.user.role === "event_manager") {
        if (existing.event) {
            await assertEventAccess(req.user, existing.event);
        } else if (String(existing.createdBy) !== String(req.user._id)) {
            return next(new AppError("You do not have permission to delete this coupon", 403));
        }
    }

    await Coupon.updateOne({ _id: couponId }, { $set: { isDeleted: true, deletedAt: new Date() } });
    return successRes(res, 200, true, "Coupon deleted successfully", null);
});
