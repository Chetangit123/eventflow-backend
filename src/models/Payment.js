const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const PaymentSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: 'User' },
    refType: { type: String, enum: ['ticketBooking'], default: 'ticketBooking' },
    refId: { type: Schema.Types.ObjectId },
    amount: Number,
    currency: { type: String, default: 'INR' },
    method: { type: String, enum: ['razorpay', 'free', 'admin', 'other'] },
    status: { type: String, enum: ['pending', 'successful', 'failed', 'refunded'], default: 'pending' },
    meta: Schema.Types.Mixed,
}, { timestamps: true });

softDelete(PaymentSchema);
module.exports = mongoose.model('Payment', PaymentSchema);
