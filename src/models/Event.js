const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const EventSchema = new Schema({
    title: { type: String, required: true, trim: true },
    slug: { type: String, trim: true, lowercase: true },
    description: { type: String, default: '' },
    category: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    eventType: {
        type: String,
        enum: ['single', 'multi_session'],
        default: 'single'
    },
    status: {
        type: String,
        enum: ['draft', 'published', 'cancelled', 'completed'],
        default: 'published'
    },
    venueName: { type: String, required: true, trim: true },
    address: {
        address: { type: String, default: '' },
        landmark: { type: String, default: '' },
        city: { type: String, default: '' },
        state: { type: String, default: '' },
        pincode: { type: String, default: '' },
        country: { type: String, default: 'India' },
        maplink: { type: String, default: '' },
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
    },
    images: { type: [String], default: [] },
    banner: { type: String, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },

    // Per-event ticketing & checkout configuration
    ticketPrefix: { type: String, trim: true, uppercase: true, default: 'EVT' },
    collectAttendeeDetailsPerTicket: { type: Boolean, default: false },
    enableSeasonPass: { type: Boolean, default: false },
    seasonPassPrice: { type: Number, default: null },
    maxTicketsPerBooking: { type: Number, default: 10 },
    platformFeePercent: { type: Number, default: 5 },
    ticketTemplate: { type: Schema.Types.ObjectId, ref: 'TicketTemplate', default: null },
    seasonPassTemplate: { type: Schema.Types.ObjectId, ref: 'TicketTemplate', default: null },

    // Optional check-in scan window (HH:mm in Asia/Kolkata); empty = full day on event/session date
    checkInStartTime: { type: String, default: '' },
    checkInEndTime: { type: String, default: '' },

    // Per-event extras & policies
    highlights: { type: [String], default: [] },
    faqs: [{
        question: { type: String, trim: true },
        answer: { type: String, trim: true }
    }],
    allowCancellation: { type: Boolean, default: false },
    cancellationPolicy: { type: String, default: '' },
    enableWaitlist: { type: Boolean, default: true },

    // Display ordering & pinning
    isFeatured: { type: Boolean, default: false },
    isPinned: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },

    // Back-office operations & team scoping
    budgetAmount: { type: Number, default: 0, min: 0 },
    assignedManagers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    lineup: [{
        name: { type: String, required: true, trim: true },
        role: { type: String, trim: true, default: '' },
        bio: { type: String, trim: true, default: '' },
        photo: { type: String, trim: true, default: '' },
        stage: { type: String, trim: true, default: '' },
        sessionDay: { type: String, trim: true, default: '' },
        startTime: { type: String, trim: true, default: '' },
        endTime: { type: String, trim: true, default: '' },
        sortOrder: { type: Number, default: 0 }
    }],
    sponsors: [{
        name: { type: String, required: true, trim: true },
        tier: {
            type: String,
            enum: ['Title', 'Gold', 'Silver', 'Media', 'Stall Partner', 'Partner'],
            default: 'Partner'
        },
        logo: { type: String, trim: true, default: '' },
        website: { type: String, trim: true, default: '' },
        stallNumber: { type: String, trim: true, default: '' },
        description: { type: String, trim: true, default: '' },
        sortOrder: { type: Number, default: 0 }
    }],

    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isActive: { type: Boolean, default: true },
    isVisible: { type: Boolean, default: true }
}, { timestamps: true });

EventSchema.index({ isDeleted: 1, isActive: 1, isVisible: 1, startDate: 1, endDate: 1 });
EventSchema.index({ isPinned: -1, sortOrder: 1, createdAt: -1 });
EventSchema.index({ category: 1 });

softDelete(EventSchema);
module.exports = mongoose.model('Event', EventSchema);
