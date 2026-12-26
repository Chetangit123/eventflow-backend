const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const TicketSubSchema = new Schema({
    ticketId: { type: String, required: true },
    qrData: { type: String },
    qrImage: String,
    imagePath: String, // PNG path
    pdfPath: String,   // PDF path
    attendeeName: String,
    attendeePhone: String,
    attendeeEmail: String,
    tierName: String,
    isVipTicket: { type: Boolean, default: false },
    validForAllDays: { type: Boolean, default: false },
    scanned: { type: Boolean, default: false },
    scannedAt: { type: Date },

    scanHistory: [{
        scannedAt: { type: Date, default: Date.now },
        gate: { type: String },
        session: { type: Schema.Types.ObjectId, ref: 'EventSession' }
    }],

    status: { type: String, enum: ['pending', 'generated', 'failed'], default: 'pending' },
    error: String
}, { _id: false, timestamps: true });

const TicketBookingSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventSession: { type: Schema.Types.ObjectId, ref: 'EventSession', required: true },
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    quantity: { type: Number, required: true },
    attendeeDetails: [{
        name: String,
        phone: String,
        email: String
    }],
    pricePerTicket: Number,
    ticketSubtotal: Number,
    discountAmount: { type: Number, default: 0 },
    couponCode: { type: String, default: null },
    tierId: { type: Schema.Types.ObjectId, default: null },
    tierName: { type: String, default: '' },
    totalAmount: Number,
    platformFee: Number,
    currency: { type: String, default: 'INR' },
    seatLockExpiresAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: '' },

    paymentMethod: { type: String, enum: ['razorpay', 'free', 'admin'], required: true },
    paymentStatus: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending' },
    paymentProcessedUsing: { type: String, enum: ['verify-api', 'webhook', 'admin-manual', 'free-rsvp'] },

    ticketStatus: { type: String, enum: ['pending', 'processing', 'retrying', 'confirmed', 'failed', 'cancelled'], default: 'pending' },

    retryCount: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    processingAt: { type: Date },

    paymentInitiatedAt: { type: Date, default: Date.now },
    razorpayOrderId: String,
    razorpayPaymentId: String,
    razorpaySignature: String,

    tickets: [TicketSubSchema],
    bookedAt: { type: Date, default: Date.now },
    notes: String,
    generatedBy: { type: String, enum: ['user', 'admin', 'event_manager'], default: 'user' },
    isVipTicket: { type: Boolean, default: false },
    validForAllDays: { type: Boolean, default: false },
}, { timestamps: true });

TicketBookingSchema.index({ user: 1, eventSession: 1 });
TicketBookingSchema.index({ ticketStatus: 1, paymentStatus: 1, updatedAt: 1 });
TicketBookingSchema.index({ 'tickets.ticketId': 1 });
TicketBookingSchema.index({
    event: 1,
    ticketStatus: 1,
    "tickets.isVipTicket": 1,
    "tickets.validForAllDays": 1,
    "tickets.createdAt": -1
});

softDelete(TicketBookingSchema);

module.exports = mongoose.model('TicketBooking', TicketBookingSchema);
