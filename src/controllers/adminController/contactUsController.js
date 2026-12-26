const ContactUs = require("../../models/contactUs");
const { successRes } = require("../../utils/responseFormatter");
const AppError = require("../../utils/AppError");
const catchAsync = require("../../utils/catchAsync");

module.exports.getAllContactUs = catchAsync(async (req, res, next) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const { type } = req.query;
    const skip = (page - 1) * limit;
    const query = {};
    if (type) {
        query.status = type;
    }

    const [totalContactUs, contactUs] = await Promise.all([
        ContactUs.countDocuments({ ...query }),
        ContactUs.find({ ...query }).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ]);
    return successRes(res, 200, true, "Contact Us fetched successfully", {
        totalContactUs,
        pageNo: page,
        limit,
        totalPages: Math.ceil(totalContactUs / limit),
        data: contactUs,
    });
});