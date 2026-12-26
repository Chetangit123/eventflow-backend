const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const CouponSchema = new Schema({
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, default: '' },
    discountType: { type: String, enum: ['percentage', 'flat'], required: true },
    discountValue: { type: Number, required: true, min: 0 },
    maxDiscountAmount: { type: Number, default: null },
    minOrderAmount: { type: Number, default: 0 },
    event: { type: Schema.Types.ObjectId, ref: 'Event', default: null },
    usageLimit: { type: Number, default: null },
    usedCount: { type: Number, default: 0 },
    validFrom: { type: Date, default: Date.now },
    validUntil: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

CouponSchema.index({ code: 1, isDeleted: 1 });
CouponSchema.index({ event: 1, isActive: 1 });

softDelete(CouponSchema);
module.exports = mongoose.model('Coupon', CouponSchema);
