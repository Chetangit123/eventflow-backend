const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const EventVendorSchema = new Schema({
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    serviceRole: { type: String, trim: true, default: '' },
    contractAmount: { type: Number, required: true, min: 0, default: 0 },
    advancePaid: { type: Number, min: 0, default: 0 },
    pendingBalance: { type: Number, min: 0, default: 0 },
    paymentStatus: {
        type: String,
        enum: ['pending', 'partial', 'paid'],
        default: 'pending'
    },
    dueDate: { type: Date, default: null },
    contractDocUrl: { type: String, trim: true, default: '' },
    status: {
        type: String,
        enum: ['booked', 'confirmed', 'completed', 'cancelled'],
        default: 'booked'
    },
    syncToExpenses: { type: Boolean, default: true },
    notes: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

EventVendorSchema.pre('validate', function (next) {
    const contract = Math.max(0, Number(this.contractAmount) || 0);
    const paid = Math.max(0, Number(this.advancePaid) || 0);
    this.contractAmount = contract;
    this.advancePaid = paid;
    this.pendingBalance = Math.max(0, contract - paid);

    if (contract > 0) {
        if (paid >= contract) {
            this.paymentStatus = 'paid';
        } else if (paid > 0) {
            this.paymentStatus = 'partial';
        } else {
            this.paymentStatus = 'pending';
        }
    } else if (paid > 0) {
        this.paymentStatus = 'paid';
    }
    next();
});

EventVendorSchema.index({ event: 1, isDeleted: 1 });
EventVendorSchema.index({ vendor: 1, isDeleted: 1 });

softDelete(EventVendorSchema);
module.exports = mongoose.model('EventVendor', EventVendorSchema);
