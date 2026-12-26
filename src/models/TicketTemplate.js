const mongoose = require('mongoose');
const { Schema } = mongoose;
const softDelete = require('../utils/softDelete');

const TicketElementSchema = new Schema({
    id: { type: String, required: true },
    type: {
        type: String,
        enum: ['field', 'text', 'qr', 'logo', 'shape', 'divider', 'sticker', 'image'],
        default: 'field'
    },
    fieldKey: { type: String, default: '' },
    stickerKey: { type: String, default: '' },
    imageUrl: { type: String, default: '' },
    hidden: { type: Boolean, default: false },
    text: { type: String, default: '' },
    labelPrefix: { type: String, default: '' },
    x: { type: Number, default: 24 },
    y: { type: Number, default: 24 },
    width: { type: Number, default: 200 },
    height: { type: Number, default: 36 },
    fontSize: { type: Number, default: 15 },
    fontWeight: { type: String, default: '600' },
    fontFamily: { type: String, default: "'Segoe UI', Arial, sans-serif" },
    color: { type: String, default: '#ffffff' },
    backgroundColor: { type: String, default: 'transparent' },
    borderColor: { type: String, default: 'transparent' },
    borderWidth: { type: Number, default: 0 },
    borderRadius: { type: Number, default: 8 },
    textAlign: { type: String, enum: ['left', 'center', 'right'], default: 'left' },
    textTransform: { type: String, enum: ['none', 'uppercase', 'capitalize'], default: 'none' },
    letterSpacing: { type: Number, default: 0 },
    opacity: { type: Number, default: 1 },
    zIndex: { type: Number, default: 1 }
}, { _id: false });

const TicketTemplateSchema = new Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, trim: true, default: '' },
    category: {
        type: String,
        enum: ['classic', 'vip', 'season', 'mobile', 'badge', 'custom'],
        default: 'custom'
    },
    description: { type: String, trim: true, default: '' },
    isPreset: { type: Boolean, default: false },
    presetKey: { type: String, default: '' },
    isDefault: { type: Boolean, default: false },

    canvasWidth: { type: Number, default: 820 },
    canvasHeight: { type: Number, default: 340 },
    backgroundType: { type: String, enum: ['solid', 'gradient', 'image'], default: 'gradient' },
    backgroundColor: { type: String, default: '#111827' },
    backgroundGradient: { type: String, default: 'linear-gradient(135deg, #111827 0%, #3b0764 55%, #5A0117 100%)' },
    backgroundImageUrl: { type: String, default: '' },
    backgroundOverlayColor: { type: String, default: '#09090b' },
    backgroundOverlayOpacity: { type: Number, default: 0.45 },
    bottomBackgroundImageUrl: { type: String, default: '' },
    bottomOverlayOpacity: { type: Number, default: 0.72 },
    showPerforation: { type: Boolean, default: true },
    accentGlow: { type: Boolean, default: true },
    borderColor: { type: String, default: '#a855f7' },
    borderWidth: { type: Number, default: 2 },
    borderRadius: { type: Number, default: 20 },

    elements: { type: [TicketElementSchema], default: [] },

    // Legacy optional HTML fields preserved
    html: { type: String, default: '' },
    css: { type: String, default: '' },
    variables: { type: [String], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

TicketTemplateSchema.index({ isDeleted: 1, presetKey: 1 });

softDelete(TicketTemplateSchema);
module.exports = mongoose.model('TicketTemplate', TicketTemplateSchema);
