const SiteSettings = require('../../models/SiteSettings');
const Banner = require('../../models/Banner');
const LegalDocument = require('../../models/Leagal.modal');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/AppError');
const { successRes } = require('../../utils/responseFormatter');
const { isValidId } = require('../../utils/helper');
const ENVIRONMENT = require('../../config/env');

async function getOrCreateSettings() {
    let settings = await SiteSettings.findOne({ key: 'global' }).lean();
    if (!settings) {
        const created = await SiteSettings.create({ key: 'global' });
        settings = created.toObject();
    }
    return settings;
}

exports.uploadSiteAsset = catchAsync(async (req, res, next) => {
    const file = req.file;
    if (!file) return next(new AppError('No image uploaded', 400));
    const url = `${ENVIRONMENT.IMAGE_FILE_PATH}/siteAssets/${file.filename}`;
    return successRes(res, 201, true, 'Asset uploaded successfully', {
        fileName: file.filename,
        originalName: file.originalname,
        url
    });
});

exports.getCmsSettings = catchAsync(async (req, res, next) => {
    const [settings, banners] = await Promise.all([
        getOrCreateSettings(),
        Banner.find({ isDeleted: false }).populate('event', 'title').sort({ sortOrder: 1, createdAt: -1 }).lean()
    ]);

    return successRes(res, 200, true, 'CMS settings fetched successfully', {
        settings,
        banners
    });
});

exports.updateCmsSettings = catchAsync(async (req, res, next) => {
    const allowedFields = [
        'siteName',
        'tagline',
        'logoUrl',
        'footerLogoUrl',
        'faviconUrl',
        'primaryColor',
        'accentColor',
        'defaultEventSort',
        'showPastEvents',
        'defaultTicketTemplateId',
        'announcementEnabled',
        'announcements',
        'sections',
        'trustBadges',
        'promoBanner',
        'partnerLogos',
        'reviews',
        'aboutSection',
        'faqs',
        'supportEmail',
        'supportPhone',
        'whatsappNumber',
        'officeAddress',
        'mapLink',
        'socialLinks',
        'footer'
    ];

    const updatePayload = {};
    allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) {
            if (field === 'defaultTicketTemplateId') {
                updatePayload[field] = req.body[field] && isValidId(req.body[field]) ? req.body[field] : null;
            } else {
                updatePayload[field] = req.body[field];
            }
        }
    });

    const settings = await SiteSettings.findOneAndUpdate(
        { key: 'global' },
        { $set: updatePayload },
        { upsert: true, new: true }
    ).lean();

    return successRes(res, 200, true, 'Website CMS settings saved successfully', settings);
});

exports.getPublicCmsData = catchAsync(async (req, res, next) => {
    const now = new Date();
    const [settings, banners] = await Promise.all([
        getOrCreateSettings(),
        Banner.find({
            isDeleted: false,
            isActive: true,
            $and: [
                { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
                { $or: [{ endDate: null }, { endDate: { $gte: now } }] }
            ]
        })
            .populate('event', 'title slug startDate endDate')
            .sort({ sortOrder: 1, createdAt: -1 })
            .lean()
    ]);

    return successRes(res, 200, true, 'Site settings fetched', {
        ...settings,
        banners
    });
});

// ---------- Hero Banner CRUD ----------
exports.createBanner = catchAsync(async (req, res, next) => {
    const { title, subtitle, tag, imageUrl, ctaLabel, ctaHref, event, sortOrder, startDate, endDate, isActive } = req.body;
    if (!title || !imageUrl) {
        return next(new AppError('Banner title and imageUrl are required', 400));
    }

    const banner = await Banner.create({
        title: String(title).trim(),
        subtitle: subtitle || '',
        tag: tag || '',
        imageUrl,
        ctaLabel: ctaLabel || 'Explore Events',
        ctaHref: ctaHref || (event && isValidId(event) ? `/events/view-details?eventId=${event}` : '/events'),
        event: event && isValidId(event) ? event : null,
        sortOrder: Number(sortOrder) || 0,
        startDate: startDate || null,
        endDate: endDate || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true
    });

    const populated = await Banner.findById(banner._id).populate('event', 'title').lean();
    return successRes(res, 201, true, 'Hero banner created successfully', populated);
});

exports.getAllBanners = catchAsync(async (req, res, next) => {
    const banners = await Banner.find({ isDeleted: false })
        .populate('event', 'title')
        .sort({ sortOrder: 1, createdAt: -1 })
        .lean();
    return successRes(res, 200, true, 'Banners fetched successfully', banners);
});

exports.updateBanner = catchAsync(async (req, res, next) => {
    const { bannerId, ...updates } = req.body;
    if (!bannerId || !isValidId(bannerId)) {
        return next(new AppError('Valid bannerId is required', 400));
    }

    const banner = await Banner.findOne({ _id: bannerId, isDeleted: false });
    if (!banner) return next(new AppError('Banner not found', 404));

    const fields = ['title', 'subtitle', 'tag', 'imageUrl', 'ctaLabel', 'ctaHref', 'sortOrder', 'isActive'];
    fields.forEach((f) => {
        if (updates[f] !== undefined) banner[f] = updates[f];
    });
    if (updates.event !== undefined) banner.event = updates.event && isValidId(updates.event) ? updates.event : null;
    if (updates.startDate !== undefined) banner.startDate = updates.startDate || null;
    if (updates.endDate !== undefined) banner.endDate = updates.endDate || null;

    await banner.save();
    const populated = await Banner.findById(banner._id).populate('event', 'title').lean();
    return successRes(res, 200, true, 'Banner updated successfully', populated);
});

exports.deleteBanner = catchAsync(async (req, res, next) => {
    const { bannerId } = req.body;
    if (!bannerId || !isValidId(bannerId)) {
        return next(new AppError('Valid bannerId is required', 400));
    }
    const banner = await Banner.findOneAndUpdate(
        { _id: bannerId, isDeleted: false },
        { $set: { isDeleted: true, deletedAt: new Date() } },
        { new: true }
    );
    if (!banner) return next(new AppError('Banner not found', 404));
    return successRes(res, 200, true, 'Banner deleted successfully', null);
});

exports.deletePolicy = catchAsync(async (req, res, next) => {
    const { policyId } = req.body;
    if (!policyId || !isValidId(policyId)) return next(new AppError('Valid policyId is required', 400));
    await LegalDocument.deleteOne({ _id: policyId });
    return successRes(res, 200, true, 'Policy deleted successfully', null);
});
