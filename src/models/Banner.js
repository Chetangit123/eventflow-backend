const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const BannerSchema = new Schema({
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, trim: true, default: '' },
    tag: { type: String, trim: true, default: 'Live Concerts • Cultural Nights • Experiences' },
    imageUrl: { type: String, required: true, trim: true },
    ctaLabel: { type: String, trim: true, default: 'Explore Events' },
    ctaHref: { type: String, trim: true, default: '/events' },
    event: { type: Schema.Types.ObjectId, ref: 'Event', default: null },
    sortOrder: { type: Number, default: 0 },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

BannerSchema.index({ isDeleted: 1, isActive: 1, sortOrder: 1 });

softDelete(BannerSchema);
module.exports = mongoose.model('Banner', BannerSchema);
