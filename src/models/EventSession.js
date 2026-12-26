const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const TicketTierSchema = new Schema({
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    totalCapacity: { type: Number, required: true, min: 1 },
    remainingCapacity: { type: Number, required: true, min: 0 },
    perks: { type: [String], default: [] },
    ticketTemplate: { type: Schema.Types.ObjectId, ref: 'TicketTemplate', default: null },
    isVip: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true }
});

const EventSessionSchema = new Schema({
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    specialNameOfDay: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    sessionOrder: { type: Number, default: 0 },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    pricePerTicket: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    totalCapacity: { type: Number, required: true, min: 1 },
    remainingCapacity: { type: Number, required: true, min: 0 },
    ticketTiers: { type: [TicketTierSchema], default: [] },
    checkInStartTime: { type: String, default: '' },
    checkInEndTime: { type: String, default: '' },
    status: { type: String, enum: ['scheduled', 'cancelled', 'completed'], default: 'scheduled' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

EventSessionSchema.index({ event: 1, date: 1 });

softDelete(EventSessionSchema);
module.exports = mongoose.model('EventSession', EventSessionSchema);
