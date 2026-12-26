const Joi = require("joi");

const addressSchema = Joi.object({
    address: Joi.string().allow(null, "").max(300),
    landmark: Joi.string().allow(null, "").max(200),
    city: Joi.string().required().max(200),
    state: Joi.string().allow(null, "").max(200),
    pincode: Joi.string().allow(null, "").max(20),
    country: Joi.string().allow(null, "").default("India"),
    maplink: Joi.string().uri().allow(null, ""),
    lat: Joi.number().min(-90).max(90).allow(null),
    lng: Joi.number().min(-180).max(180).allow(null)
});

const ticketTierSchema = Joi.object({
    _id: Joi.string().optional(),
    name: Joi.string().min(1).max(80).required(),
    description: Joi.string().allow(null, "").max(300).optional(),
    price: Joi.number().min(0).required(),
    totalCapacity: Joi.number().integer().min(1).required(),
    remainingCapacity: Joi.number().integer().min(0).optional(),
    perks: Joi.array().items(Joi.string()).default([]),
    ticketTemplate: Joi.string().allow(null, "").optional(),
    isVip: Joi.boolean().default(false),
    isActive: Joi.boolean().default(true)
});

const singleSessionInputSchema = Joi.object({
    _id: Joi.string().optional(),
    specialNameOfDay: Joi.string().allow(null, "").optional(),
    date: Joi.date().optional(),
    startTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
    endTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
    pricePerTicket: Joi.number().min(0).required(),
    currency: Joi.string().default("INR"),
    totalCapacity: Joi.number().integer().min(1).required(),
    remainingCapacity: Joi.number().integer().min(0).optional(),
    ticketTiers: Joi.array().items(ticketTierSchema).optional(),
    checkInStartTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    checkInEndTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    status: Joi.string().valid("scheduled", "cancelled", "completed").default("scheduled")
});

const multiSessionItemSchema = Joi.object({
    _id: Joi.string().optional(),
    specialNameOfDay: Joi.string().min(1).required(),
    description: Joi.string().allow(null, "").optional(),
    date: Joi.date().required(),
    startTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
    endTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
    pricePerTicket: Joi.number().min(0).required(),
    currency: Joi.string().default("INR"),
    totalCapacity: Joi.number().integer().min(1).required(),
    remainingCapacity: Joi.number().integer().min(0).optional(),
    ticketTiers: Joi.array().items(ticketTierSchema).optional(),
    checkInStartTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    checkInEndTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    status: Joi.string().valid("scheduled", "cancelled", "completed").default("scheduled")
});

const createEvent = Joi.object({
    title: Joi.string().min(3).max(150).required(),
    slug: Joi.string().pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).allow(null, "").optional(),
    description: Joi.string().required().max(4000),
    category: Joi.string().allow(null, "").optional(),
    eventType: Joi.string().valid("single", "multi_session").default("single"),
    status: Joi.string().valid("draft", "published", "cancelled", "completed").default("published"),
    venueName: Joi.string().required().max(200),
    address: addressSchema.optional(),
    images: Joi.array().items(Joi.string().uri()).default([]),
    banner: Joi.string().uri().allow(null, "").optional(),
    startDate: Joi.date().required(),
    endDate: Joi.date().required().min(Joi.ref("startDate"))
        .messages({ "date.min": "End date must be on or after start date" }),

    ticketPrefix: Joi.string().max(10).allow(null, "").optional(),
    collectAttendeeDetailsPerTicket: Joi.boolean().default(false),
    enableSeasonPass: Joi.boolean().default(false),
    seasonPassPrice: Joi.number().min(0).allow(null).optional(),
    maxTicketsPerBooking: Joi.number().integer().min(1).max(50).default(10),
    platformFeePercent: Joi.number().min(0).max(50).default(5),
    checkInStartTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    checkInEndTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    isFeatured: Joi.boolean().default(false),
    isPinned: Joi.boolean().default(false),
    sortOrder: Joi.number().integer().default(0),
    isActive: Joi.boolean().default(true),
    isVisible: Joi.boolean().default(true),
    highlights: Joi.array().items(Joi.string()).optional(),
    faqs: Joi.array().items(Joi.object({
        question: Joi.string().required(),
        answer: Joi.string().required()
    })).optional(),
    allowCancellation: Joi.boolean().default(false),
    cancellationPolicy: Joi.string().allow(null, "").optional(),
    enableWaitlist: Joi.boolean().default(true),
    budgetAmount: Joi.number().min(0).default(0),
    ticketTemplate: Joi.string().allow(null, "").optional(),
    seasonPassTemplate: Joi.string().allow(null, "").optional(),

    singleSession: singleSessionInputSchema.optional(),
    sessions: Joi.array().items(multiSessionItemSchema).optional(),
});

const updateEvent = Joi.object({
    eventId: Joi.string().required(),
    title: Joi.string().min(3).max(150).required(),
    slug: Joi.string().pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).allow(null, "").optional(),
    description: Joi.string().required().max(4000),
    category: Joi.string().allow(null, "").optional(),
    eventType: Joi.string().valid("single", "multi_session").optional(),
    status: Joi.string().valid("draft", "published", "cancelled", "completed").optional(),
    venueName: Joi.string().required().max(200),
    address: addressSchema.optional(),
    images: Joi.array().items(Joi.string().uri()).default([]),
    banner: Joi.string().uri().allow(null, "").optional(),
    startDate: Joi.date().required(),
    endDate: Joi.date().required().min(Joi.ref("startDate"))
        .messages({ "date.min": "End date must be on or after start date" }),

    ticketPrefix: Joi.string().max(10).allow(null, "").optional(),
    collectAttendeeDetailsPerTicket: Joi.boolean().optional(),
    enableSeasonPass: Joi.boolean().optional(),
    seasonPassPrice: Joi.number().min(0).allow(null).optional(),
    maxTicketsPerBooking: Joi.number().integer().min(1).max(50).optional(),
    platformFeePercent: Joi.number().min(0).max(50).optional(),
    checkInStartTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    checkInEndTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    isFeatured: Joi.boolean().optional(),
    isPinned: Joi.boolean().optional(),
    sortOrder: Joi.number().integer().optional(),
    isActive: Joi.boolean().optional(),
    isVisible: Joi.boolean().optional(),
    highlights: Joi.array().items(Joi.string()).optional(),
    faqs: Joi.array().items(Joi.object({
        question: Joi.string().required(),
        answer: Joi.string().required()
    })).optional(),
    allowCancellation: Joi.boolean().optional(),
    cancellationPolicy: Joi.string().allow(null, "").optional(),
    enableWaitlist: Joi.boolean().optional(),
    budgetAmount: Joi.number().min(0).optional(),
    ticketTemplate: Joi.string().allow(null, "").optional(),
    seasonPassTemplate: Joi.string().allow(null, "").optional(),

    singleSession: singleSessionInputSchema.optional(),
    sessions: Joi.array().items(multiSessionItemSchema).optional(),
});

const createEventSession = Joi.array().items(
    Joi.object({
        event: Joi.string().required(),
        specialNameOfDay: Joi.string().required(),
        description: Joi.string().allow(null, "").optional(),
        date: Joi.date().required(),
        startTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
        endTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
        pricePerTicket: Joi.number().min(0).required(),
        currency: Joi.string().default("INR"),
        totalCapacity: Joi.number().integer().min(1).required(),
        remainingCapacity: Joi.number().integer().min(0).required(),
        status: Joi.string().valid("scheduled", "cancelled", "completed").default("scheduled")
    })
).min(1).required();

const generateTicketFromAdminSideSchema = Joi.object({
    sessionId: Joi.string().required().messages({
        'string.empty': 'Session ID is required',
        'any.required': 'Session ID is required'
    }),
    eventId: Joi.string().required().messages({
        'string.empty': 'Event ID is required',
        'any.required': 'Event ID is required'
    }),
    quantity: Joi.number().integer().min(1).required().messages({
        'number.base': 'Quantity must be a number',
        'number.integer': 'Quantity must be an integer',
        'number.min': 'Quantity must be at least 1',
        'any.required': 'Quantity is required'
    }),
    isVipTicket: Joi.boolean().optional().default(false),
    isValidForAllDays: Joi.boolean().optional().default(false),
    ticketName: Joi.string().required().messages({
        'string.empty': 'Ticket Name is required',
        'any.required': 'Ticket Name is required'
    })
});

const updateEventSession = Joi.object({
    sessionId: Joi.string().required(),
    event: Joi.string().optional(),
    specialNameOfDay: Joi.string().optional(),
    description: Joi.string().allow(null, "").optional(),
    date: Joi.date().optional(),
    startTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
    endTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
    pricePerTicket: Joi.number().min(0).optional(),
    currency: Joi.string().default("INR").optional(),
    totalCapacity: Joi.number().integer().min(1).optional(),
    remainingCapacity: Joi.number().integer().min(0).optional(),
    checkInStartTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    checkInEndTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).allow(null, "").optional(),
    status: Joi.string().valid("scheduled", "cancelled", "completed").optional(),
});

const reorderEventsSchema = Joi.object({
    events: Joi.array().items(
        Joi.object({
            eventId: Joi.string().required(),
            sortOrder: Joi.number().integer().required(),
            isPinned: Joi.boolean().optional(),
            isFeatured: Joi.boolean().optional()
        })
    ).min(1).required(),
    defaultEventSort: Joi.string().valid("live_newest", "manual", "date_asc", "newest").optional()
});

module.exports = {
    createEvent,
    updateEvent,
    createEventSession,
    generateTicketFromAdminSideSchema,
    updateEventSession,
    reorderEventsSchema
};
