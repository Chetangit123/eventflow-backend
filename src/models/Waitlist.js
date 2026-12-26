const mongoose = require('mongoose');
const { Schema } = mongoose;

const WaitlistSchema = new Schema({
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    eventSession: { type: Schema.Types.ObjectId, ref: 'EventSession', default: null },
    tierName: { type: String, default: '' },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '', trim: true },
    quantityRequested: { type: Number, default: 1, min: 1 },
    status: { type: String, enum: ['waiting', 'notified', 'converted'], default: 'waiting' },
    notifiedAt: { type: Date, default: null }
}, { timestamps: true });

WaitlistSchema.index({ event: 1, eventSession: 1, status: 1 });

module.exports = mongoose.model('Waitlist', WaitlistSchema);
