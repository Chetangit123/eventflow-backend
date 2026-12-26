const { default: mongoose } = require("mongoose");
const slugify = require("slugify");
const Event = require("../../models/Event");
const EventSession = require("../../models/EventSession");
const SiteSettings = require("../../models/SiteSettings");
const GatekeeperScan = require("../../models/GatekeeperScan");
const QueryBuilder = require("../../services/queryBuilder");
const catchAsync = require("../../utils/catchAsync");
const { successRes } = require("../../utils/responseFormatter");
const AppError = require("../../utils/AppError");
const { generateEventCode, isValidId } = require("../../utils/helper");
const { getAccessibleEventIds, assertEventAccess, resolveScopedEventFilter } = require("../../helper/scopeHelper");
const ENVIRONMENT = require("../../config/env.js");

function normalizeDateOnly(dateInput) {
    const d = new Date(dateInput);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function getEffectiveEndDate(endDate, startDate) {
    const end = new Date(endDate);
    if (
        end.getUTCHours() === 0 &&
        end.getUTCMinutes() === 0 &&
        end.getUTCSeconds() === 0
    ) {
        end.setUTCHours(23, 59, 59, 999);
    }
    if (startDate && end < new Date(startDate)) {
        return new Date(startDate);
    }
    return end;
}

function computeLiveStatus(event, now = new Date()) {
    const start = new Date(event.startDate);
    const end = getEffectiveEndDate(event.endDate, event.startDate);
    if (event.status === "cancelled") return { liveStatus: "cancelled", liveBucket: 3 };
    if (event.status === "completed") return { liveStatus: "completed", liveBucket: 2 };
    if (start <= now && end >= now) return { liveStatus: "ongoing", liveBucket: 0 };
    if (start > now) return { liveStatus: "upcoming", liveBucket: 1 };
    return { liveStatus: "completed", liveBucket: 2 };
}

async function getOrCreateSiteSettings() {
    let settings = await SiteSettings.findOne({ key: "global" }).lean();
    if (!settings) {
        settings = await SiteSettings.create({ key: "global" });
        settings = settings.toObject();
    }
    return settings;
}

exports.uploadBannerImage = catchAsync(async (req, res, next) => {
    const file = req.file;
    if (!file) return next(new AppError("No file uploaded", 400));
    const fileUrl = `${ENVIRONMENT.IMAGE_FILE_PATH}/eventBanners/${file.filename}`;
    return successRes(res, 201, true, "File uploaded successfully", { ...file, url: fileUrl });
});

exports.uploadEventImages = catchAsync(async (req, res, next) => {
    const files = req.files;
    if (!files || files.length === 0) {
        return next(new AppError("No files uploaded", 400));
    }

    const response = files.map((file) => ({
        originalName: file.originalname,
        fileName: file.filename,
        mimeType: file.mimetype,
        size: file.size,
        url: `${ENVIRONMENT.IMAGE_FILE_PATH}/eventImages/${file.filename}`,
    }));

    return successRes(res, 201, true, "Files uploaded successfully", response);
});

function normalizeTiers(rawTiers = [], existingTiers = []) {
    if (!Array.isArray(rawTiers) || rawTiers.length === 0) return [];
    return rawTiers.map((t) => {
        const prev = t._id
            ? existingTiers.find((et) => String(et._id) === String(t._id))
            : null;
        const total = Math.max(1, Number(t.totalCapacity) || 1);
        const booked = prev ? Math.max(0, (prev.totalCapacity || 0) - (prev.remainingCapacity || 0)) : 0;
        const remaining =
            t.remainingCapacity !== undefined
                ? Math.min(total, Math.max(0, Number(t.remainingCapacity)))
                : Math.max(0, total - booked);
        return {
            ...(t._id && isValidId(t._id) ? { _id: t._id } : {}),
            name: String(t.name || "General").trim(),
            description: String(t.description || "").trim(),
            price: Math.max(0, Number(t.price) || 0),
            totalCapacity: total,
            remainingCapacity: remaining,
            perks: Array.isArray(t.perks) ? t.perks.filter(Boolean) : [],
            ticketTemplate: t.ticketTemplate && isValidId(t.ticketTemplate) ? t.ticketTemplate : null,
            isVip: Boolean(t.isVip),
            isActive: t.isActive !== undefined ? Boolean(t.isActive) : true
        };
    });
}

function deriveSessionNumbersFromTiers(tiers, fallbackPrice, fallbackTotal, fallbackRem) {
    if (!tiers || tiers.length === 0) {
        return {
            pricePerTicket: Number(fallbackPrice) || 0,
            totalCapacity: Number(fallbackTotal) || 1,
            remainingCapacity: fallbackRem !== undefined ? Number(fallbackRem) : Number(fallbackTotal) || 1
        };
    }
    const activeTiers = tiers.filter((t) => t.isActive !== false);
    const source = activeTiers.length ? activeTiers : tiers;
    return {
        pricePerTicket: Math.min(...source.map((t) => Number(t.price || 0))),
        totalCapacity: source.reduce((sum, t) => sum + Number(t.totalCapacity || 0), 0),
        remainingCapacity: source.reduce((sum, t) => sum + Number(t.remainingCapacity || 0), 0)
    };
}

exports.createEvent = catchAsync(async (req, res, next) => {
    const {
        title,
        slug,
        description,
        category,
        eventType = "single",
        status = "published",
        venueName,
        address,
        images = [],
        banner = "",
        startDate,
        endDate,
        ticketPrefix,
        collectAttendeeDetailsPerTicket = false,
        enableSeasonPass = false,
        seasonPassPrice = null,
        maxTicketsPerBooking = 10,
        platformFeePercent = 5,
        checkInStartTime = "",
        checkInEndTime = "",
        isFeatured = false,
        isPinned = false,
        sortOrder = 0,
        isActive = true,
        isVisible = true,
        highlights = [],
        faqs = [],
        allowCancellation = false,
        cancellationPolicy = "",
        enableWaitlist = true,
        budgetAmount = 0,
        ticketTemplate = null,
        seasonPassTemplate = null,
        singleSession,
        sessions = []
    } = req.body;

    const createdBy = req.user?._id || req.body.createdBy;
    const finalSlug = slug
        ? slugify(slug, { lower: true, strict: true })
        : `${slugify(title, { lower: true, strict: true })}-${Date.now().toString().slice(-4)}`;
    const finalPrefix = (ticketPrefix || generateEventCode(title)).toUpperCase();

    // Validate single vs multi-session payload before creating event
    let sessionsPayload = [];
    if (eventType === "single") {
        if (!singleSession) {
            return next(new AppError("Ticket pricing, timing, and capacity are required for a single event", 400));
        }
        const sessionDate = normalizeDateOnly(singleSession.date || startDate);
        const tiers = normalizeTiers(singleSession.ticketTiers || []);
        const nums = deriveSessionNumbersFromTiers(
            tiers,
            singleSession.pricePerTicket,
            singleSession.totalCapacity,
            singleSession.remainingCapacity
        );
        sessionsPayload = [{
            specialNameOfDay: singleSession.specialNameOfDay?.trim() || title,
            description: "",
            sessionOrder: 0,
            date: sessionDate,
            startTime: singleSession.startTime,
            endTime: singleSession.endTime,
            pricePerTicket: nums.pricePerTicket,
            currency: singleSession.currency || "INR",
            totalCapacity: nums.totalCapacity,
            remainingCapacity: nums.remainingCapacity,
            ticketTiers: tiers,
            checkInStartTime: singleSession.checkInStartTime || "",
            checkInEndTime: singleSession.checkInEndTime || "",
            status: singleSession.status || "scheduled",
            createdBy
        }];
    } else {
        if (!Array.isArray(sessions) || sessions.length === 0) {
            return next(new AppError("At least one day/session is required for a multi-session event", 400));
        }
        const eventStart = normalizeDateOnly(startDate);
        const eventEnd = normalizeDateOnly(endDate);
        const seen = new Set();

        sessionsPayload = sessions.map((s, idx) => {
            const sDate = normalizeDateOnly(s.date);
            if (sDate < eventStart || sDate > eventEnd) {
                throw new AppError(`Session "${s.specialNameOfDay}" date (${s.date}) is outside event date range`, 400);
            }
            const key = `${sDate.toISOString()}_${s.startTime}_${s.endTime}`;
            if (seen.has(key)) {
                throw new AppError(`Duplicate session found for ${s.date} (${s.startTime} - ${s.endTime})`, 400);
            }
            seen.add(key);

            const tiers = normalizeTiers(s.ticketTiers || []);
            const nums = deriveSessionNumbersFromTiers(
                tiers,
                s.pricePerTicket,
                s.totalCapacity,
                s.remainingCapacity
            );
            if (nums.remainingCapacity > nums.totalCapacity) {
                throw new AppError(`Remaining capacity cannot exceed total capacity for "${s.specialNameOfDay}"`, 400);
            }

            return {
                specialNameOfDay: s.specialNameOfDay.trim(),
                description: s.description || "",
                sessionOrder: idx,
                date: sDate,
                startTime: s.startTime,
                endTime: s.endTime,
                pricePerTicket: nums.pricePerTicket,
                currency: s.currency || "INR",
                totalCapacity: nums.totalCapacity,
                remainingCapacity: nums.remainingCapacity,
                ticketTiers: tiers,
                checkInStartTime: s.checkInStartTime || "",
                checkInEndTime: s.checkInEndTime || "",
                status: s.status || "scheduled",
                createdBy
            };
        });
    }

    const event = await Event.create({
        title,
        slug: finalSlug,
        description,
        category: category && isValidId(category) ? category : null,
        eventType,
        status,
        venueName,
        address: address || {},
        images,
        banner,
        startDate,
        endDate,
        ticketPrefix: finalPrefix,
        collectAttendeeDetailsPerTicket: Boolean(collectAttendeeDetailsPerTicket),
        enableSeasonPass: eventType === "multi_session" ? Boolean(enableSeasonPass) : false,
        seasonPassPrice:
            eventType === "multi_session" && enableSeasonPass && seasonPassPrice !== null && seasonPassPrice !== ""
                ? Number(seasonPassPrice)
                : null,
        maxTicketsPerBooking: Number(maxTicketsPerBooking) || 10,
        platformFeePercent: platformFeePercent !== undefined ? Number(platformFeePercent) : 5,
        checkInStartTime: checkInStartTime || "",
        checkInEndTime: checkInEndTime || "",
        isFeatured: Boolean(isFeatured),
        isPinned: Boolean(isPinned),
        sortOrder: Number(sortOrder) || 0,
        isActive: Boolean(isActive),
        isVisible: Boolean(isVisible),
        highlights: Array.isArray(highlights) ? highlights.filter(Boolean) : [],
        faqs: Array.isArray(faqs) ? faqs.filter((f) => f.question && f.answer) : [],
        allowCancellation: Boolean(allowCancellation),
        cancellationPolicy: cancellationPolicy || "",
        enableWaitlist: Boolean(enableWaitlist),
        budgetAmount: Math.max(0, Number(budgetAmount) || 0),
        ticketTemplate: ticketTemplate && isValidId(ticketTemplate) ? ticketTemplate : null,
        seasonPassTemplate: seasonPassTemplate && isValidId(seasonPassTemplate) ? seasonPassTemplate : null,
        createdBy
    });

    const sessionsToInsert = sessionsPayload.map((s) => ({ ...s, event: event._id }));
    const createdSessions = await EventSession.insertMany(sessionsToInsert);

    const populated = await Event.findById(event._id).populate("category", "name slug color icon").lean();
    populated.sessions = createdSessions;

    return successRes(res, 201, true, "Event created successfully", populated);
});

exports.getAllEvents = catchAsync(async (req, res, next) => {
    const {
        status,
        eventType,
        category,
        city,
        priceType,
        search,
        sortBy,
        includeDrafts,
        visibleOnly
    } = req.query;

    const settings = await getOrCreateSiteSettings();
    const activeSort = sortBy || settings.defaultEventSort || "live_newest";

    const matchFilter = { isDeleted: false };

    if (status !== undefined && status !== "") {
        if (status === "true" || status === "false") {
            matchFilter.isActive = status === "true";
        } else {
            matchFilter.status = status;
        }
    }

    if (visibleOnly === "true") {
        matchFilter.isActive = true;
        matchFilter.isVisible = true;
        matchFilter.status = { $ne: "draft" };
    } else if (includeDrafts !== "true" && !req.user) {
        matchFilter.status = { $ne: "draft" };
    }

    if (eventType && ["single", "multi_session"].includes(eventType)) {
        matchFilter.eventType = eventType;
    }

    if (req.user?.role === "event_manager") {
        const accessibleIds = await getAccessibleEventIds(req.user);
        if (accessibleIds !== null) {
            matchFilter._id = { $in: accessibleIds };
        }
    }

    if (category && isValidId(category)) {
        matchFilter.category = new mongoose.Types.ObjectId(category);
    }

    if (city && city.trim()) {
        matchFilter["address.city"] = { $regex: new RegExp(city.trim(), "i") };
    }

    if (search && search.trim()) {
        const regex = new RegExp(search.trim(), "i");
        matchFilter.$or = [
            { title: regex },
            { venueName: regex },
            { description: regex },
            { "address.city": regex }
        ];
    }

    const events = await Event.aggregate([
        { $match: matchFilter },
        {
            $lookup: {
                from: "categories",
                localField: "category",
                foreignField: "_id",
                as: "categoryDoc"
            }
        },
        {
            $unwind: {
                path: "$categoryDoc",
                preserveNullAndEmptyArrays: true
            }
        },
        {
            $lookup: {
                from: "eventsessions",
                let: { eventId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$event", "$$eventId"] },
                                    { $eq: ["$isDeleted", false] }
                                ]
                            }
                        }
                    },
                    { $sort: { date: 1, sessionOrder: 1 } }
                ],
                as: "sessions"
            }
        }
    ]);

    const now = new Date();
    let enriched = events.map((ev) => {
        const { liveStatus, liveBucket } = computeLiveStatus(ev, now);
        const activeSessions = (ev.sessions || []).filter((s) => s.status !== "cancelled");
        const prices = activeSessions.flatMap((s) => {
            if (Array.isArray(s.ticketTiers) && s.ticketTiers.length > 0) {
                return s.ticketTiers.filter((t) => t.isActive !== false).map((t) => Number(t.price || 0));
            }
            return [Number(s.pricePerTicket || 0)];
        });
        const minPrice = prices.length ? Math.min(...prices) : 0;
        const maxPrice = prices.length ? Math.max(...prices) : 0;
        const totalCapacity = (ev.sessions || []).reduce((sum, s) => sum + (s.totalCapacity || 0), 0);
        const totalRemainingCapacity = (ev.sessions || []).reduce((sum, s) => sum + (s.remainingCapacity || 0), 0);

        return {
            ...ev,
            category: ev.categoryDoc || null,
            categoryDoc: undefined,
            liveStatus,
            liveBucket,
            minPrice,
            maxPrice,
            totalCapacity,
            totalRemainingCapacity,
            sessionCount: (ev.sessions || []).length,
        };
    });

    if (priceType === "free") {
        enriched = enriched.filter((e) => e.minPrice === 0);
    } else if (priceType === "paid") {
        enriched = enriched.filter((e) => e.maxPrice > 0);
    }

    enriched.sort((a, b) => {
        if (activeSort === "manual") {
            if ((a.sortOrder || 0) !== (b.sortOrder || 0)) {
                return (a.sortOrder || 0) - (b.sortOrder || 0);
            }
            if (a.liveBucket !== b.liveBucket) return a.liveBucket - b.liveBucket;
            return new Date(b.createdAt) - new Date(a.createdAt);
        }

        if (activeSort === "date_asc") {
            if (a.liveBucket !== b.liveBucket) return a.liveBucket - b.liveBucket;
            return new Date(a.startDate) - new Date(b.startDate);
        }

        if (activeSort === "newest") {
            return new Date(b.createdAt) - new Date(a.createdAt);
        }

        if (activeSort === "price_asc") {
            if (a.liveBucket !== b.liveBucket) return a.liveBucket - b.liveBucket;
            return a.minPrice - b.minPrice;
        }

        if (activeSort === "price_desc") {
            if (a.liveBucket !== b.liveBucket) return a.liveBucket - b.liveBucket;
            return b.minPrice - a.minPrice;
        }

        // Default: "live_newest" (pinned first if manually pinned, then ongoing first, then upcoming newest first)
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
            return a.isPinned ? -1 : 1;
        }
        if (a.isPinned && b.isPinned && (a.sortOrder || 0) !== (b.sortOrder || 0)) {
            return (a.sortOrder || 0) - (b.sortOrder || 0);
        }
        if (a.liveBucket !== b.liveBucket) {
            return a.liveBucket - b.liveBucket;
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return successRes(res, 200, true, "Events retrieved successfully", enriched);
});

exports.getEvent = catchAsync(async (req, res, next) => {
    const eventId = req.query?.eventId;
    if (!eventId || !isValidId(eventId)) return next(new AppError("Valid Event id is required", 400));

    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, eventId);
    }

    const events = await Event.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(eventId),
                isDeleted: false
            }
        },
        {
            $lookup: {
                from: "categories",
                localField: "category",
                foreignField: "_id",
                as: "categoryDoc"
            }
        },
        {
            $unwind: {
                path: "$categoryDoc",
                preserveNullAndEmptyArrays: true
            }
        },
        {
            $lookup: {
                from: "eventsessions",
                let: { eventId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$event", "$$eventId"] },
                                    { $eq: ["$isDeleted", false] }
                                ]
                            }
                        }
                    },
                    { $sort: { date: 1, sessionOrder: 1 } }
                ],
                as: "sessions"
            }
        }
    ]);

    if (!events.length) {
        return next(new AppError("Event not found", 404));
    }

    const now = new Date();
    const ev = events[0];
    const { liveStatus, liveBucket } = computeLiveStatus(ev, now);
    const formatted = {
        ...ev,
        category: ev.categoryDoc || null,
        categoryDoc: undefined,
        liveStatus,
        liveBucket
    };

    return successRes(res, 200, true, "Event retrieved successfully", [formatted]);
});

exports.changeEventStatus = catchAsync(async (req, res, next) => {
    const { eventId, isActive, status, isVisible } = req.body || {};
    if (!eventId) return next(new AppError("Event id is required", 400));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, eventId);
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) {
        return next(new AppError("Event not found", 404));
    }

    if (isActive !== undefined) {
        if (![true, false].includes(isActive)) return next(new AppError("Invalid isActive value", 400));
        event.isActive = isActive;
    }
    if (isVisible !== undefined) {
        event.isVisible = Boolean(isVisible);
    }
    if (status && ["draft", "published", "cancelled", "completed"].includes(status)) {
        event.status = status;
    }

    await event.save();
    return successRes(res, 200, true, "Event status updated successfully", event);
});

exports.updateEvent = catchAsync(async (req, res, next) => {
    const {
        eventId,
        title,
        slug,
        description,
        category,
        eventType,
        status,
        venueName,
        address,
        images,
        banner,
        startDate,
        endDate,
        ticketPrefix,
        collectAttendeeDetailsPerTicket,
        enableSeasonPass,
        seasonPassPrice,
        maxTicketsPerBooking,
        platformFeePercent,
        checkInStartTime,
        checkInEndTime,
        isFeatured,
        isPinned,
        sortOrder,
        isActive,
        isVisible,
        highlights,
        faqs,
        allowCancellation,
        cancellationPolicy,
        enableWaitlist,
        budgetAmount,
        ticketTemplate,
        seasonPassTemplate,
        singleSession,
        sessions
    } = req.body;

    if (!eventId || !isValidId(eventId)) return next(new AppError("Valid Event id is required", 400));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, eventId);
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) {
        return next(new AppError("Event not found", 404));
    }

    const nextEventType = eventType || event.eventType || "single";

    event.title = title;
    if (slug) event.slug = slugify(slug, { lower: true, strict: true });
    event.description = description;
    if (category !== undefined) event.category = category && isValidId(category) ? category : null;
    event.eventType = nextEventType;
    if (status) event.status = status;
    event.venueName = venueName;
    if (address) event.address = address;
    if (images) event.images = images;
    if (banner !== undefined) event.banner = banner;
    event.startDate = startDate;
    event.endDate = endDate;
    if (ticketPrefix) event.ticketPrefix = ticketPrefix.toUpperCase();
    if (collectAttendeeDetailsPerTicket !== undefined) {
        event.collectAttendeeDetailsPerTicket = Boolean(collectAttendeeDetailsPerTicket);
    }
    if (enableSeasonPass !== undefined) {
        event.enableSeasonPass = nextEventType === "multi_session" ? Boolean(enableSeasonPass) : false;
    }
    if (seasonPassPrice !== undefined) {
        event.seasonPassPrice =
            nextEventType === "multi_session" && event.enableSeasonPass && seasonPassPrice !== null && seasonPassPrice !== ""
                ? Number(seasonPassPrice)
                : null;
    }
    if (maxTicketsPerBooking !== undefined) event.maxTicketsPerBooking = Number(maxTicketsPerBooking);
    if (platformFeePercent !== undefined) event.platformFeePercent = Number(platformFeePercent);
    if (checkInStartTime !== undefined) event.checkInStartTime = checkInStartTime || "";
    if (checkInEndTime !== undefined) event.checkInEndTime = checkInEndTime || "";
    if (isFeatured !== undefined) event.isFeatured = Boolean(isFeatured);
    if (isPinned !== undefined) event.isPinned = Boolean(isPinned);
    if (sortOrder !== undefined) event.sortOrder = Number(sortOrder) || 0;
    if (isActive !== undefined) event.isActive = Boolean(isActive);
    if (isVisible !== undefined) event.isVisible = Boolean(isVisible);
    if (highlights !== undefined) event.highlights = Array.isArray(highlights) ? highlights.filter(Boolean) : [];
    if (faqs !== undefined) event.faqs = Array.isArray(faqs) ? faqs.filter((f) => f.question && f.answer) : [];
    if (allowCancellation !== undefined) event.allowCancellation = Boolean(allowCancellation);
    if (cancellationPolicy !== undefined) event.cancellationPolicy = cancellationPolicy || "";
    if (enableWaitlist !== undefined) event.enableWaitlist = Boolean(enableWaitlist);
    if (budgetAmount !== undefined) event.budgetAmount = Math.max(0, Number(budgetAmount) || 0);
    if (ticketTemplate !== undefined) {
        event.ticketTemplate = ticketTemplate && isValidId(ticketTemplate) ? ticketTemplate : null;
    }
    if (seasonPassTemplate !== undefined) {
        event.seasonPassTemplate = seasonPassTemplate && isValidId(seasonPassTemplate) ? seasonPassTemplate : null;
    }

    await event.save();

    // Sync single session or multi sessions when provided inline
    if (nextEventType === "single" && singleSession) {
        const existingSessions = await EventSession.find({ event: event._id, isDeleted: false }).sort({ createdAt: 1 });
        const targetDate = normalizeDateOnly(singleSession.date || startDate);
        if (existingSessions.length > 0) {
            const primary = existingSessions[0];
            const tiers = normalizeTiers(singleSession.ticketTiers || [], primary.ticketTiers || []);
            const bookedCount = Math.max(0, (primary.totalCapacity || 0) - (primary.remainingCapacity || 0));
            const nums = deriveSessionNumbersFromTiers(
                tiers,
                singleSession.pricePerTicket,
                singleSession.totalCapacity,
                singleSession.remainingCapacity !== undefined
                    ? singleSession.remainingCapacity
                    : Math.max(0, (Number(singleSession.totalCapacity) || 1) - bookedCount)
            );
            primary.specialNameOfDay = singleSession.specialNameOfDay?.trim() || title;
            primary.date = targetDate;
            primary.startTime = singleSession.startTime;
            primary.endTime = singleSession.endTime;
            primary.pricePerTicket = nums.pricePerTicket;
            primary.currency = singleSession.currency || "INR";
            primary.totalCapacity = nums.totalCapacity;
            primary.remainingCapacity = Math.min(nums.totalCapacity, nums.remainingCapacity);
            primary.ticketTiers = tiers;
            if (singleSession.checkInStartTime !== undefined) primary.checkInStartTime = singleSession.checkInStartTime || "";
            if (singleSession.checkInEndTime !== undefined) primary.checkInEndTime = singleSession.checkInEndTime || "";
            if (singleSession.status) primary.status = singleSession.status;
            await primary.save();
        } else {
            const tiers = normalizeTiers(singleSession.ticketTiers || []);
            const nums = deriveSessionNumbersFromTiers(
                tiers,
                singleSession.pricePerTicket,
                singleSession.totalCapacity,
                singleSession.remainingCapacity
            );
            await EventSession.create({
                event: event._id,
                specialNameOfDay: singleSession.specialNameOfDay?.trim() || title,
                date: targetDate,
                startTime: singleSession.startTime,
                endTime: singleSession.endTime,
                pricePerTicket: nums.pricePerTicket,
                currency: singleSession.currency || "INR",
                totalCapacity: nums.totalCapacity,
                remainingCapacity: nums.remainingCapacity,
                ticketTiers: tiers,
                checkInStartTime: singleSession.checkInStartTime || "",
                checkInEndTime: singleSession.checkInEndTime || "",
                status: singleSession.status || "scheduled",
                createdBy: req.user?._id
            });
        }
    } else if (nextEventType === "multi_session" && Array.isArray(sessions)) {
        const existingSessions = await EventSession.find({ event: event._id, isDeleted: false });
        const incomingIds = new Set(sessions.filter((s) => s._id).map((s) => String(s._id)));

        for (const existing of existingSessions) {
            if (!incomingIds.has(String(existing._id))) {
                existing.isDeleted = true;
                existing.deletedAt = new Date();
                await existing.save();
            }
        }

        for (let idx = 0; idx < sessions.length; idx++) {
            const s = sessions[idx];
            const sDate = normalizeDateOnly(s.date);
            if (s._id && isValidId(s._id)) {
                const existing = existingSessions.find((ex) => String(ex._id) === String(s._id));
                if (existing) {
                    const tiers = normalizeTiers(s.ticketTiers || [], existing.ticketTiers || []);
                    const booked = Math.max(0, (existing.totalCapacity || 0) - (existing.remainingCapacity || 0));
                    const nums = deriveSessionNumbersFromTiers(
                        tiers,
                        s.pricePerTicket,
                        s.totalCapacity,
                        s.remainingCapacity !== undefined
                            ? s.remainingCapacity
                            : Math.max(0, (Number(s.totalCapacity) || 1) - booked)
                    );
                    existing.specialNameOfDay = s.specialNameOfDay.trim();
                    existing.description = s.description || "";
                    existing.sessionOrder = idx;
                    existing.date = sDate;
                    existing.startTime = s.startTime;
                    existing.endTime = s.endTime;
                    existing.pricePerTicket = nums.pricePerTicket;
                    existing.currency = s.currency || "INR";
                    existing.totalCapacity = nums.totalCapacity;
                    existing.remainingCapacity = Math.min(nums.totalCapacity, nums.remainingCapacity);
                    existing.ticketTiers = tiers;
                    if (s.checkInStartTime !== undefined) existing.checkInStartTime = s.checkInStartTime || "";
                    if (s.checkInEndTime !== undefined) existing.checkInEndTime = s.checkInEndTime || "";
                    if (s.status) existing.status = s.status;
                    await existing.save();
                    continue;
                }
            }
            const tiers = normalizeTiers(s.ticketTiers || []);
            const nums = deriveSessionNumbersFromTiers(tiers, s.pricePerTicket, s.totalCapacity, s.remainingCapacity);
            await EventSession.create({
                event: event._id,
                specialNameOfDay: s.specialNameOfDay.trim(),
                description: s.description || "",
                sessionOrder: idx,
                date: sDate,
                startTime: s.startTime,
                endTime: s.endTime,
                pricePerTicket: nums.pricePerTicket,
                currency: s.currency || "INR",
                totalCapacity: nums.totalCapacity,
                remainingCapacity: nums.remainingCapacity,
                ticketTiers: tiers,
                checkInStartTime: s.checkInStartTime || "",
                checkInEndTime: s.checkInEndTime || "",
                status: s.status || "scheduled",
                createdBy: req.user?._id
            });
        }
    }

    const updatedSessions = await EventSession.find({ event: event._id, isDeleted: false }).sort({ date: 1, sessionOrder: 1 });
    const updated = await Event.findById(event._id).populate("category", "name slug color icon").lean();
    updated.sessions = updatedSessions;

    return successRes(res, 200, true, "Event updated successfully", updated);
});

exports.reorderEvents = catchAsync(async (req, res, next) => {
    const { events, defaultEventSort } = req.body;

    if (req.user?.role === "event_manager") {
        for (const item of events) {
            await assertEventAccess(req.user, item.eventId);
        }
    }

    const bulkOps = events.map((item) => ({
        updateOne: {
            filter: { _id: item.eventId, isDeleted: false },
            update: {
                $set: {
                    sortOrder: Number(item.sortOrder) || 0,
                    ...(item.isPinned !== undefined ? { isPinned: Boolean(item.isPinned) } : {}),
                    ...(item.isFeatured !== undefined ? { isFeatured: Boolean(item.isFeatured) } : {})
                }
            }
        }
    }));

    if (bulkOps.length > 0) {
        await Event.bulkWrite(bulkOps);
    }

    if (defaultEventSort) {
        await SiteSettings.findOneAndUpdate(
            { key: "global" },
            { $set: { defaultEventSort } },
            { upsert: true, new: true }
        );
    }

    return successRes(res, 200, true, "Event order updated successfully", null);
});

exports.getEventDisplaySettings = catchAsync(async (req, res, next) => {
    const settings = await getOrCreateSiteSettings();
    return successRes(res, 200, true, "Display settings fetched successfully", settings);
});

exports.updateEventDisplaySettings = catchAsync(async (req, res, next) => {
    const { defaultEventSort, showPastEvents } = req.body;
    const update = {};
    if (defaultEventSort && ["live_newest", "manual", "date_asc", "newest"].includes(defaultEventSort)) {
        update.defaultEventSort = defaultEventSort;
    }
    if (showPastEvents !== undefined) {
        update.showPastEvents = Boolean(showPastEvents);
    }

    const settings = await SiteSettings.findOneAndUpdate(
        { key: "global" },
        { $set: update },
        { upsert: true, new: true }
    );
    return successRes(res, 200, true, "Display settings updated successfully", settings);
});

exports.deleteEvent = catchAsync(async (req, res, next) => {
    const eventId = req.body?.eventId;
    if (!eventId) return next(new AppError("Event id is required", 400));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, eventId);
    }

    const qb = new QueryBuilder(Event);
    const event = await qb.findOne({ _id: eventId }).exec();

    if (!event) {
        return next(new AppError("Event not found", 404));
    }

    event.isDeleted = true;
    event.deletedAt = Date.now();
    await event.save();

    await EventSession.updateMany(
        { event: eventId, isDeleted: false },
        { $set: { isDeleted: true, deletedAt: Date.now() } }
    );

    return successRes(res, 200, true, "Event and related sessions deleted successfully", null);
});

exports.createEventSession = catchAsync(async (req, res, next) => {
    const createdBy = req.user._id;
    const sessionsData = req.body;

    const eventIds = [...new Set(sessionsData.map(s => s.event))];
    if (req.user?.role === "event_manager") {
        for (const evId of eventIds) {
            await assertEventAccess(req.user, evId);
        }
    }
    const events = await Event.find({ _id: { $in: eventIds }, isDeleted: false });

    if (events.length !== eventIds.length) {
        return next(new AppError("One or more events not found", 404));
    }

    const seen = new Set();
    for (const session of sessionsData) {
        const event = events.find(e => e._id.toString() === session.event);
        const startDate = normalizeDateOnly(event.startDate);
        const endDate = normalizeDateOnly(event.endDate);
        const sessionDate = normalizeDateOnly(new Date(session.date));

        if (sessionDate < startDate || sessionDate > endDate) {
            return next(new AppError(`Session date ${session.date} is outside event date range`, 400));
        }

        const key = `${session.event}_${sessionDate.toISOString()}_${session.startTime}_${session.endTime}`;
        if (seen.has(key)) {
            return next(new AppError(`Please provide unique sessions for date ${session.date}`, 400));
        }
        seen.add(key);

        if (session.remainingCapacity > session.totalCapacity) {
            return next(new AppError(`Remaining capacity cannot be greater than total capacity for ${session.specialNameOfDay}`, 400));
        }

        const existing = await EventSession.findOne({
            event: session.event,
            date: sessionDate,
            startTime: session.startTime,
            endTime: session.endTime,
            isDeleted: false
        });

        if (existing) {
            return next(new AppError(`Session already exists for event on ${session.date} with same timings`, 400));
        }
    }

    const sessionsToInsert = sessionsData.map(session => ({
        ...session,
        date: normalizeDateOnly(session.date),
        createdBy
    }));

    const insertedSessions = await EventSession.insertMany(sessionsToInsert);
    return successRes(res, 201, true, "Event sessions created successfully", insertedSessions);
});

exports.getEventSessionBySessionId = catchAsync(async (req, res, next) => {
    const sessionId = req.query.sessionId;
    if (!sessionId || !isValidId(sessionId)) {
        return next(new AppError("Valid Session id is required", 400));
    }

    const qb = new QueryBuilder(EventSession);
    qb.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(sessionId),
                isDeleted: false
            }
        },
        {
            $lookup: {
                from: "events",
                localField: "event",
                foreignField: "_id",
                as: "eventDetails"
            }
        },
        { $unwind: "$eventDetails" }
    ]);

    const session = await qb.query;
    if (!session.length) {
        return next(new AppError("Event session not found", 404));
    }

    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, session[0].event);
    }

    return successRes(res, 200, true, "Event session found successfully", session[0]);
});

exports.deleteEventSession = catchAsync(async (req, res, next) => {
    const sessionId = req.body?.sessionId;
    if (!sessionId) return next(new AppError("Session id is required", 400));
    const qb = new QueryBuilder(EventSession);
    const session = await qb.findOne({ _id: sessionId }).exec();
    if (!session) {
        return next(new AppError("Event session not found", 404));
    }
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, session.event);
    }
    session.isDeleted = true;
    session.deletedAt = Date.now();
    await session.save();
    return successRes(res, 200, true, "Event session deleted successfully", session);
});

exports.changeEventSessionStatus = catchAsync(async (req, res, next) => {
    const sessionId = req.body?.sessionId;
    const sessionStatus = req.body?.sessionStatus;
    if (!sessionId) return next(new AppError("Session id is required", 400));
    if (!['scheduled', 'cancelled', 'completed'].includes(sessionStatus)) return next(new AppError("Invalid sessionStatus value", 400));
    const qb = new QueryBuilder(EventSession);
    const session = await qb.findOne({ _id: sessionId }).exec();
    if (!session) {
        return next(new AppError("Event session not found", 404));
    }
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, session.event);
    }
    session.status = sessionStatus;
    await session.save();
    return successRes(res, 200, true, "Event session status updated successfully", session);
});

exports.getGatekeeperScannedHistory = catchAsync(async (req, res, next) => {
    const gatekeeperId = req.query?.gatekeeperId;
    const {
        eventId,
        sessionId,
        search,
        result,
        page = 1,
        limit = 10,
        sortBy = "scannedAt",
        sortOrder = "desc"
    } = req.query;

    const filters = { isDeleted: false };
    if (gatekeeperId) filters.gatekeeper = gatekeeperId;
    const eventScope = await resolveScopedEventFilter(req.user, eventId || null);
    if (eventScope !== undefined) filters.event = eventScope;
    if (sessionId) filters.eventSession = sessionId;
    if (search) filters.ticketId = { $regex: search, $options: "i" };

    if (result) {
        const resultMap = {
            valid: "valid",
            invalid: "not_found",
            already_used: "already_scanned"
        };
        filters.result = resultMap[result] || result;
    }

    const sort = { [sortBy]: sortOrder === "asc" ? 1 : -1 };
    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const perPage = parseInt(limit, 10);

    const scans = await GatekeeperScan.find(filters)
        .populate({ path: "eventSession", select: "specialNameOfDay date startTime endTime" })
        .populate({ path: "event", select: "title" })
        .populate({ path: "gatekeeper", select: "name" })
        .sort(sort)
        .skip(skip)
        .limit(perPage)
        .lean();

    const formattedScans = scans.map(scan => ({
        ...scan,
        ticketRef: scan.ticketRef || { attendeeName: null, status: "invalid_ticket" }
    }));

    const total = await GatekeeperScan.countDocuments(filters);

    return successRes(res, 200, true, "Scanned history fetched", {
        totalDocument: total,
        page: parseInt(page, 10),
        limit: perPage,
        totalPages: Math.ceil(total / perPage),
        scans: formattedScans
    });
});

exports.updateEventSession = catchAsync(async (req, res, next) => {
    const { sessionId, ...updateFields } = req.body;
    if (!sessionId) return next(new AppError("sessionId is required", 400));

    const session = await EventSession.findById(sessionId);
    if (!session) return next(new AppError("Event session not found", 404));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, session.event);
    }

    if (updateFields.date) {
        const event = await Event.findById(session.event);
        if (!event) return next(new AppError("Associated event not found", 404));

        const sessionDate = normalizeDateOnly(new Date(updateFields.date));
        if (sessionDate < normalizeDateOnly(event.startDate) || sessionDate > normalizeDateOnly(event.endDate)) {
            return next(new AppError("Session date is outside event date range", 400));
        }
        updateFields.date = sessionDate;
    }

    if (updateFields.totalCapacity !== undefined && updateFields.remainingCapacity !== undefined) {
        if (updateFields.remainingCapacity > updateFields.totalCapacity) {
            return next(new AppError("Remaining capacity cannot be greater than total capacity", 400));
        }
    }

    if (updateFields.date || updateFields.startTime || updateFields.endTime) {
        const existing = await EventSession.findOne({
            _id: { $ne: sessionId },
            event: session.event,
            date: updateFields.date || session.date,
            startTime: updateFields.startTime || session.startTime,
            endTime: updateFields.endTime || session.endTime,
            isDeleted: false
        });
        if (existing) return next(new AppError("Another session exists for the same date and time", 400));
    }

    Object.keys(updateFields).forEach(key => {
        session[key] = updateFields[key];
    });

    await session.save();
    return successRes(res, 200, true, "Event session updated successfully", session);
});

exports.updateEventSessionStatus = catchAsync(async (req, res, next) => {
    const { sessionId, status } = req.body;
    if (!sessionId || !status) return next(new AppError("sessionId and status are required", 400));
    if (!["scheduled", "cancelled", "completed"].includes(status)) return next(new AppError("Invalid status value", 400));

    const session = await EventSession.findById(sessionId);
    if (!session) return next(new AppError("Event session not found", 404));
    if (req.user?.role === "event_manager") {
        await assertEventAccess(req.user, session.event);
    }

    session.status = status;
    await session.save();
    return successRes(res, 200, true, "Event session status updated successfully", session);
});
