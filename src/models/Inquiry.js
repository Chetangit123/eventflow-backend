const mongoose = require('mongoose');
const { Schema } = mongoose;

const InquirySchema = new Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '', trim: true },
    organization: { type: String, default: '', trim: true },
    event: { type: Schema.Types.ObjectId, ref: 'Event', default: null },
    inquiryType: {
        type: String,
        enum: ['group_booking', 'corporate', 'sponsor', 'stall', 'general'],
        default: 'group_booking'
    },
    attendeeCount: { type: Number, default: 1 },
    message: { type: String, required: true },
    status: { type: String, enum: ['new', 'contacted', 'resolved'], default: 'new' },
    notes: { type: String, default: '' }
}, { timestamps: true });

InquirySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Inquiry', InquirySchema);
