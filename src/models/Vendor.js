const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const VENDOR_CATEGORIES = [
    'Sound & Lights',
    'Stage & Decor',
    'Catering',
    'Security',
    'Photography & Video',
    'Tent & Venue',
    'Artists & Talent',
    'Stalls & Exhibitors',
    'Printing & Branding',
    'Logistics',
    'Other'
];

const VendorSchema = new Schema({
    name: { type: String, required: true, trim: true },
    companyName: { type: String, trim: true, default: '' },
    category: {
        type: String,
        enum: VENDOR_CATEGORIES,
        default: 'Other'
    },
    contactPerson: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    city: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    gstNumber: { type: String, trim: true, default: '' },
    bankDetails: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

VendorSchema.index({ isDeleted: 1, category: 1, name: 1 });
VendorSchema.index({ createdBy: 1 });

softDelete(VendorSchema);
module.exports = mongoose.model('Vendor', VendorSchema);
module.exports.VENDOR_CATEGORIES = VENDOR_CATEGORIES;
