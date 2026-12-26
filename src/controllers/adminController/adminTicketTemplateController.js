const QRCode = require('qrcode');
const TicketTemplate = require('../../models/TicketTemplate');
const SiteSettings = require('../../models/SiteSettings');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/AppError');
const { successRes } = require('../../utils/responseFormatter');
const { isValidId } = require('../../utils/helper');
const { ensurePresetTicketTemplates, PRESET_TEMPLATES } = require('../../seeders/defaultTicketTemplates');
const { renderTicketPreviewBuffer } = require('../../services/ticket.service');

exports.getTemplates = catchAsync(async (req, res, next) => {
    const templates = await ensurePresetTicketTemplates();
    return successRes(res, 200, true, 'Ticket templates fetched successfully', templates);
});

exports.getTemplateById = catchAsync(async (req, res, next) => {
    const { templateId } = req.query;
    if (!templateId || !isValidId(templateId)) return next(new AppError('Valid templateId is required', 400));

    const template = await TicketTemplate.findOne({ _id: templateId, isDeleted: false }).lean();
    if (!template) return next(new AppError('Ticket template not found', 404));
    return successRes(res, 200, true, 'Template fetched successfully', template);
});

exports.createTemplate = catchAsync(async (req, res, next) => {
    const {
        name,
        category = 'custom',
        description = '',
        canvasWidth = 820,
        canvasHeight = 340,
        backgroundType = 'gradient',
        backgroundColor = '#111827',
        backgroundGradient = 'linear-gradient(135deg, #111827 0%, #3b0764 55%, #5A0117 100%)',
        backgroundImageUrl = '',
        backgroundOverlayColor = '#09090b',
        backgroundOverlayOpacity = 0.45,
        bottomBackgroundImageUrl = '',
        bottomOverlayOpacity = 0.72,
        showPerforation = true,
        accentGlow = true,
        borderColor = '#a855f7',
        borderWidth = 2,
        borderRadius = 20,
        elements = [],
        isDefault = false
    } = req.body;

    if (!name || !String(name).trim()) {
        return next(new AppError('Template name is required', 400));
    }

    if (isDefault) {
        await TicketTemplate.updateMany({ isDeleted: false }, { $set: { isDefault: false } });
    }

    const template = await TicketTemplate.create({
        name: String(name).trim(),
        slug: `${String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`,
        category,
        description,
        isPreset: false,
        isDefault: Boolean(isDefault),
        canvasWidth: Number(canvasWidth) || 820,
        canvasHeight: Number(canvasHeight) || 340,
        backgroundType,
        backgroundColor,
        backgroundGradient,
        backgroundImageUrl,
        backgroundOverlayColor,
        backgroundOverlayOpacity: backgroundOverlayOpacity !== undefined ? Number(backgroundOverlayOpacity) : 0.45,
        bottomBackgroundImageUrl,
        bottomOverlayOpacity: bottomOverlayOpacity !== undefined ? Number(bottomOverlayOpacity) : 0.72,
        showPerforation: showPerforation !== undefined ? Boolean(showPerforation) : true,
        accentGlow: accentGlow !== undefined ? Boolean(accentGlow) : true,
        borderColor,
        borderWidth: Number(borderWidth ?? 2),
        borderRadius: Number(borderRadius ?? 20),
        elements,
        createdBy: req.user._id
    });

    if (isDefault) {
        await SiteSettings.findOneAndUpdate(
            { key: 'global' },
            { $set: { defaultTicketTemplateId: template._id } },
            { upsert: true }
        );
    }

    return successRes(res, 201, true, 'Ticket template created successfully', template);
});

exports.updateTemplate = catchAsync(async (req, res, next) => {
    const { templateId, ...updates } = req.body;
    if (!templateId || !isValidId(templateId)) return next(new AppError('Valid templateId is required', 400));

    const template = await TicketTemplate.findOne({ _id: templateId, isDeleted: false });
    if (!template) return next(new AppError('Template not found', 404));

    if (updates.isDefault === true) {
        await TicketTemplate.updateMany({ isDeleted: false }, { $set: { isDefault: false } });
        await SiteSettings.findOneAndUpdate(
            { key: 'global' },
            { $set: { defaultTicketTemplateId: template._id } },
            { upsert: true }
        );
    }

    const allowed = [
        'name',
        'category',
        'description',
        'canvasWidth',
        'canvasHeight',
        'backgroundType',
        'backgroundColor',
        'backgroundGradient',
        'backgroundImageUrl',
        'backgroundOverlayColor',
        'backgroundOverlayOpacity',
        'bottomBackgroundImageUrl',
        'bottomOverlayOpacity',
        'showPerforation',
        'accentGlow',
        'borderColor',
        'borderWidth',
        'borderRadius',
        'elements',
        'isDefault'
    ];
    allowed.forEach((f) => {
        if (updates[f] !== undefined) template[f] = updates[f];
    });

    await template.save();
    return successRes(res, 200, true, 'Template updated successfully', template);
});

exports.duplicateTemplate = catchAsync(async (req, res, next) => {
    const templateId = req.body.templateId || req.body.sourceTemplateId;
    const newName = req.body.newName || req.body.name;
    if (!templateId || !isValidId(templateId)) return next(new AppError('Valid templateId is required', 400));

    const source = await TicketTemplate.findOne({ _id: templateId, isDeleted: false }).lean();
    if (!source) return next(new AppError('Template not found', 404));

    const clone = await TicketTemplate.create({
        name: newName?.trim() || `${source.name} (Copy)`,
        slug: `${(source.slug || 'template')}-copy-${Date.now().toString().slice(-4)}`,
        category: source.category || 'custom',
        description: source.description || '',
        isPreset: false,
        isDefault: false,
        canvasWidth: source.canvasWidth,
        canvasHeight: source.canvasHeight,
        backgroundType: source.backgroundType,
        backgroundColor: source.backgroundColor,
        backgroundGradient: source.backgroundGradient,
        backgroundImageUrl: source.backgroundImageUrl || '',
        backgroundOverlayColor: source.backgroundOverlayColor || '#09090b',
        backgroundOverlayOpacity: source.backgroundOverlayOpacity ?? 0.45,
        bottomBackgroundImageUrl: source.bottomBackgroundImageUrl || '',
        bottomOverlayOpacity: source.bottomOverlayOpacity ?? 0.72,
        showPerforation: source.showPerforation !== undefined ? source.showPerforation : true,
        accentGlow: source.accentGlow !== undefined ? source.accentGlow : true,
        borderColor: source.borderColor,
        borderWidth: source.borderWidth,
        borderRadius: source.borderRadius,
        elements: source.elements || [],
        createdBy: req.user._id
    });

    return successRes(res, 201, true, 'Template duplicated successfully', clone);
});

exports.deleteTemplate = catchAsync(async (req, res, next) => {
    const { templateId } = req.body;
    if (!templateId || !isValidId(templateId)) return next(new AppError('Valid templateId is required', 400));

    const template = await TicketTemplate.findOne({ _id: templateId, isDeleted: false });
    if (!template) return next(new AppError('Template not found', 404));

    if (template.isPreset) {
        return next(new AppError('Built-in preset templates cannot be deleted. Duplicate & customize instead!', 400));
    }

    template.isDeleted = true;
    template.deletedAt = new Date();
    await template.save();

    return successRes(res, 200, true, 'Template deleted successfully', null);
});

exports.resetPresetTemplates = catchAsync(async (req, res, next) => {
    for (const preset of PRESET_TEMPLATES) {
        await TicketTemplate.findOneAndUpdate(
            { presetKey: preset.presetKey, isDeleted: false },
            { $set: { ...preset, isPreset: true } },
            { upsert: true, new: true }
        );
    }
    const all = await TicketTemplate.find({ isDeleted: false }).sort({ isPreset: -1, createdAt: 1 }).lean();
    return successRes(res, 200, true, 'Pre-seeded templates restored successfully', all);
});

exports.previewDownload = catchAsync(async (req, res, next) => {
    const { templatePayload, format = 'png', sampleData = {} } = req.body;
    if (!templatePayload) return next(new AppError('templatePayload is required', 400));

    const settings = await SiteSettings.findOne({ key: 'global' }).lean();

    const qrCode = await QRCode.toDataURL(
        JSON.stringify({ ticketId: sampleData.ticketId || 'EVT-2026-DEMO99', attendeeName: sampleData.attendeeName || 'Priya Sharma' }),
        { errorCorrectionLevel: 'H', margin: 1, width: 300, color: { dark: '#000000', light: '#ffffff' } }
    );

    const data = {
        eventTitle: sampleData.eventTitle || 'Grand Live Music Festival 2026',
        attendeeName: sampleData.attendeeName || 'Priya Sharma',
        ticketId: sampleData.ticketId || 'EVT-2026-DEMO99',
        dateText: sampleData.dateText || '24 Dec 2026',
        timeText: sampleData.timeText || '07:00 PM – 11:00 PM',
        venueText: sampleData.venueText || 'Sabarmati Riverfront Arena, Ahmedabad',
        passLabel: sampleData.tierName || 'VIP GOLD PASS',
        tierName: sampleData.tierName || 'VIP GOLD PASS',
        gate: sampleData.gate || 'VIP Gate 1',
        priceText: sampleData.priceText || '₹1,499',
        siteName: settings?.siteName || 'Eventify',
        logoUrl: settings?.logoUrl || '',
        qrCode
    };

    const buffer = await renderTicketPreviewBuffer({
        templateDoc: templatePayload,
        data,
        format: format === 'pdf' ? 'pdf' : 'png'
    });

    if (format === 'pdf') {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="ticket-preview.pdf"');
    } else {
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', 'attachment; filename="ticket-preview.png"');
    }
    return res.status(200).send(buffer);
});
