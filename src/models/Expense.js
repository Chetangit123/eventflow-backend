const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const EXPENSE_CATEGORIES = [
    'Venue',
    'Artist Fees',
    'Vendor Payouts',
    'Marketing',
    'Printing',
    'Logistics',
    'Staff',
    'Permits & Licenses',
    'Security',
    'Catering',
    'Other'
];

const ExpenseSchema = new Schema({
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    eventVendor: { type: Schema.Types.ObjectId, ref: 'EventVendor', default: null },
    title: { type: String, required: true, trim: true },
    category: {
        type: String,
        enum: EXPENSE_CATEGORIES,
        default: 'Other'
    },
    amount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, min: 0, default: 0 },
    paymentStatus: {
        type: String,
        enum: ['pending', 'partial', 'paid'],
        default: 'pending'
    },
    paymentMethod: {
        type: String,
        enum: ['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other'],
        default: 'bank_transfer'
    },
    expenseDate: { type: Date, default: Date.now },
    receiptUrl: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

ExpenseSchema.pre('validate', function (next) {
    const amt = Math.max(0, Number(this.amount) || 0);
    const paid = Math.max(0, Number(this.paidAmount) || 0);
    this.amount = amt;
    this.paidAmount = paid;

    if (amt > 0) {
        if (paid >= amt) this.paymentStatus = 'paid';
        else if (paid > 0) this.paymentStatus = 'partial';
        else this.paymentStatus = 'pending';
    } else if (paid > 0) {
        this.paymentStatus = 'paid';
    }
    next();
});

ExpenseSchema.index({ event: 1, isDeleted: 1, expenseDate: -1 });
ExpenseSchema.index({ eventVendor: 1 });

softDelete(ExpenseSchema);
module.exports = mongoose.model('Expense', ExpenseSchema);
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
