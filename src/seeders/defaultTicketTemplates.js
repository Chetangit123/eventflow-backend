const TicketTemplate = require('../models/TicketTemplate');

function buildPortraitSplitPass({
    presetKey,
    name,
    category,
    description,
    isDefault = false,
    posterUrl = '/uploads/seeded/garba-banner.jpg',
    bottomBgUrl = '',
    bottomDimOpacity = 0.78,
    bgColor = '#120822',
    bgGradient = 'linear-gradient(160deg, #1b0b33 0%, #0e061c 100%)',
    borderColor = '#eab308',
    accentColor = '#fde047',
    ribbonBg = '#2e1065',
    ribbonText = '#fde047',
    pillBg = 'rgba(234, 179, 8, 0.16)',
    defaultNote = 'Valid for scheduled event entry • One scan per attendee at the gate.',
    defaultFooter = 'Only passes purchased through official channels are valid. Carry a valid photo ID.',
    extraStickers = []
}) {
    return {
        name,
        slug: presetKey.replace(/_/g, '-'),
        category,
        description,
        isPreset: true,
        presetKey,
        isDefault,
        canvasWidth: 460,
        canvasHeight: 720,
        backgroundType: 'gradient',
        backgroundColor: bgColor,
        backgroundGradient: bgGradient,
        backgroundImageUrl: posterUrl,
        backgroundOverlayColor: bgColor,
        backgroundOverlayOpacity: 0.06,
        bottomBackgroundImageUrl: bottomBgUrl,
        bottomOverlayOpacity: bottomDimOpacity,
        showPerforation: true,
        accentGlow: true,
        borderColor,
        borderWidth: 2,
        borderRadius: 20,
        elements: [
            { id: 'poster_top', type: 'image', fieldKey: 'posterImage', x: 0, y: 0, width: 460, height: 340, borderRadius: 0, zIndex: 1 },
            {
                id: 'tier_ribbon', type: 'field', fieldKey: 'tierName',
                x: 0, y: 340, width: 460, height: 46,
                fontSize: 20, fontWeight: '900', color: ribbonText,
                backgroundColor: ribbonBg, borderColor, borderWidth: 2, borderRadius: 0,
                textAlign: 'center', textTransform: 'uppercase', letterSpacing: 2.2, zIndex: 3
            },
            { id: 'seam_div', type: 'divider', x: 0, y: 388, width: 460, height: 2, borderColor, borderWidth: 2, zIndex: 3 },
            { id: 'attendee_name', type: 'field', fieldKey: 'attendeeName', x: 22, y: 404, width: 234, height: 26, fontSize: 16, fontWeight: '800', color: '#ffffff', textTransform: 'uppercase', zIndex: 3 },
            { id: 'event_title', type: 'field', fieldKey: 'eventTitle', x: 22, y: 432, width: 234, height: 24, fontSize: 12, fontWeight: '700', color: accentColor, zIndex: 3 },
            { id: 'pass_note', type: 'text', fieldKey: 'passNote', text: defaultNote, x: 22, y: 458, width: 234, height: 34, fontSize: 10, fontWeight: '500', color: '#cbd5e1', zIndex: 3 },
            { id: 'date_text', type: 'field', fieldKey: 'dateText', x: 22, y: 500, width: 234, height: 24, fontSize: 14, fontWeight: '800', color: '#ffffff', textTransform: 'uppercase', zIndex: 3 },
            { id: 'time_text', type: 'field', fieldKey: 'timeText', labelPrefix: 'STARTING: ', x: 22, y: 526, width: 234, height: 22, fontSize: 11, fontWeight: '600', color: '#e2e8f0', zIndex: 3 },
            { id: 'venue_text', type: 'field', fieldKey: 'venueText', x: 22, y: 554, width: 234, height: 42, fontSize: 12, fontWeight: '700', color: '#ffffff', zIndex: 3 },
            { id: 'gate_badge', type: 'field', fieldKey: 'gate', x: 22, y: 604, width: 112, height: 24, fontSize: 10, fontWeight: '700', color: accentColor, backgroundColor: pillBg, borderRadius: 99, textAlign: 'center', zIndex: 3 },
            { id: 'price_pill', type: 'field', fieldKey: 'priceText', x: 142, y: 604, width: 114, height: 24, fontSize: 11, fontWeight: '800', color: '#ffffff', backgroundColor: pillBg, borderRadius: 99, textAlign: 'center', zIndex: 3 },
            { id: 'footer_note', type: 'text', fieldKey: 'footerNote', text: defaultFooter, x: 22, y: 638, width: 234, height: 58, fontSize: 9.5, fontWeight: '500', color: '#94a3b8', zIndex: 3 },
            { id: 'qr_box', type: 'qr', x: 275, y: 406, width: 162, height: 162, backgroundColor: '#ffffff', borderColor, borderWidth: 2, borderRadius: 12, zIndex: 4 },
            { id: 'ticket_id', type: 'field', fieldKey: 'ticketId', x: 272, y: 576, width: 168, height: 24, fontSize: 12, fontWeight: '800', color: accentColor, textAlign: 'center', letterSpacing: 0.6, zIndex: 3 },
            { id: 'brand_logo', type: 'logo', x: 294, y: 612, width: 124, height: 32, textAlign: 'center', color: '#ffffff', zIndex: 3 },
            { id: 'scan_hint', type: 'text', fieldKey: 'scanHint', text: 'Scan QR at Gate', x: 272, y: 652, width: 168, height: 20, fontSize: 10, fontWeight: '600', color: '#94a3b8', textAlign: 'center', zIndex: 3 },
            ...extraStickers
        ]
    };
}

function buildHorizontalSplitPass({
    presetKey,
    name,
    category,
    description,
    isDefault = false,
    posterUrl = '/uploads/seeded/concert-banner.jpg',
    bottomBgUrl = '',
    bottomDimOpacity = 0.78,
    bgColor = '#0c0a1d',
    bgGradient = 'linear-gradient(135deg, #09090b 0%, #1c1033 100%)',
    borderColor = '#eab308',
    accentColor = '#fde047',
    ribbonBg = '#2e1065',
    ribbonText = '#fde047',
    pillBg = 'rgba(234, 179, 8, 0.16)',
    defaultNote = 'Valid for scheduled entry • One scan per attendee at gate.',
    defaultFooter = 'Only passes issued via official platform are valid. Non-refundable.',
    extraStickers = []
}) {
    return {
        name,
        slug: presetKey.replace(/_/g, '-'),
        category,
        description,
        isPreset: true,
        presetKey,
        isDefault,
        canvasWidth: 820,
        canvasHeight: 470,
        backgroundType: 'gradient',
        backgroundColor: bgColor,
        backgroundGradient: bgGradient,
        backgroundImageUrl: posterUrl,
        backgroundOverlayColor: bgColor,
        backgroundOverlayOpacity: 0.06,
        bottomBackgroundImageUrl: bottomBgUrl,
        bottomOverlayOpacity: bottomDimOpacity,
        showPerforation: true,
        accentGlow: true,
        borderColor,
        borderWidth: 2,
        borderRadius: 20,
        elements: [
            { id: 'poster_top', type: 'image', fieldKey: 'posterImage', x: 0, y: 0, width: 820, height: 212, borderRadius: 0, zIndex: 1 },
            {
                id: 'tier_ribbon', type: 'field', fieldKey: 'tierName',
                x: 0, y: 212, width: 820, height: 42,
                fontSize: 19, fontWeight: '900', color: ribbonText,
                backgroundColor: ribbonBg, borderColor, borderWidth: 2, borderRadius: 0,
                textAlign: 'center', textTransform: 'uppercase', letterSpacing: 2.5, zIndex: 3
            },
            { id: 'seam_div', type: 'divider', x: 0, y: 256, width: 820, height: 2, borderColor, borderWidth: 2, zIndex: 3 },
            { id: 'attendee_name', type: 'field', fieldKey: 'attendeeName', x: 26, y: 270, width: 280, height: 26, fontSize: 18, fontWeight: '800', color: '#ffffff', textTransform: 'uppercase', zIndex: 3 },
            { id: 'event_title', type: 'field', fieldKey: 'eventTitle', x: 318, y: 272, width: 270, height: 24, fontSize: 14, fontWeight: '700', color: accentColor, textAlign: 'right', zIndex: 3 },
            { id: 'pass_note', type: 'text', fieldKey: 'passNote', text: defaultNote, x: 26, y: 300, width: 562, height: 22, fontSize: 10.5, fontWeight: '500', color: '#cbd5e1', zIndex: 3 },
            { id: 'date_text', type: 'field', fieldKey: 'dateText', x: 26, y: 332, width: 200, height: 24, fontSize: 14, fontWeight: '800', color: '#ffffff', textTransform: 'uppercase', zIndex: 3 },
            { id: 'time_text', type: 'field', fieldKey: 'timeText', labelPrefix: 'TIME: ', x: 236, y: 334, width: 195, height: 22, fontSize: 12, fontWeight: '600', color: '#e2e8f0', zIndex: 3 },
            { id: 'price_pill', type: 'field', fieldKey: 'priceText', x: 444, y: 332, width: 144, height: 24, fontSize: 12, fontWeight: '800', color: '#ffffff', backgroundColor: pillBg, borderRadius: 99, textAlign: 'center', zIndex: 3 },
            { id: 'venue_text', type: 'field', fieldKey: 'venueText', labelPrefix: 'VENUE: ', x: 26, y: 366, width: 425, height: 36, fontSize: 12.5, fontWeight: '700', color: '#ffffff', zIndex: 3 },
            { id: 'gate_badge', type: 'field', fieldKey: 'gate', x: 462, y: 368, width: 126, height: 26, fontSize: 10.5, fontWeight: '700', color: accentColor, backgroundColor: pillBg, borderRadius: 99, textAlign: 'center', zIndex: 3 },
            { id: 'footer_note', type: 'text', fieldKey: 'footerNote', text: defaultFooter, x: 26, y: 410, width: 430, height: 42, fontSize: 9.5, fontWeight: '500', color: '#94a3b8', zIndex: 3 },
            { id: 'brand_logo', type: 'logo', x: 466, y: 412, width: 122, height: 34, textAlign: 'right', color: '#ffffff', zIndex: 3 },
            { id: 'v_split', type: 'shape', x: 604, y: 268, width: 1, height: 186, backgroundColor: 'rgba(255,255,255,0.18)', zIndex: 2 },
            { id: 'qr_box', type: 'qr', x: 644, y: 268, width: 136, height: 136, backgroundColor: '#ffffff', borderColor, borderWidth: 2, borderRadius: 12, zIndex: 4 },
            { id: 'ticket_id', type: 'field', fieldKey: 'ticketId', x: 620, y: 410, width: 184, height: 22, fontSize: 12, fontWeight: '800', color: accentColor, textAlign: 'center', letterSpacing: 0.6, zIndex: 3 },
            { id: 'scan_hint', type: 'text', fieldKey: 'scanHint', text: 'Scan QR at Gate • Valid 1 Entry', x: 620, y: 434, width: 184, height: 18, fontSize: 9.5, fontWeight: '600', color: '#94a3b8', textAlign: 'center', zIndex: 3 },
            ...extraStickers
        ]
    };
}

const PRESET_TEMPLATES = [
    buildPortraitSplitPass({
        presetKey: 'classic_pass',
        name: '1. Royal Festive VIP (Portrait)',
        category: 'vip',
        description: 'Top event poster + gold VIP ribbon + dark details & QR bottom.',
        isDefault: true,
        posterUrl: '/uploads/seeded/garba-banner.jpg',
        bottomBgUrl: '/uploads/seeded/concert-banner.jpg',
        bottomDimOpacity: 0.8,
        bgColor: '#17092b',
        bgGradient: 'linear-gradient(165deg, #220b3d 0%, #120624 65%, #2a0a3d 100%)',
        borderColor: '#f59e0b',
        accentColor: '#fde047',
        ribbonBg: '#3b0764',
        ribbonText: '#fde047',
        pillBg: 'rgba(245, 158, 11, 0.2)',
        extraStickers: [
            { id: 'stk_l', type: 'sticker', stickerKey: 'gold_star', x: 26, y: 345, width: 34, height: 34, zIndex: 8 },
            { id: 'stk_r', type: 'sticker', stickerKey: 'gold_star', x: 400, y: 345, width: 34, height: 34, zIndex: 8 }
        ]
    }),
    buildHorizontalSplitPass({
        presetKey: 'vip_gold',
        name: '2. Concert Gold Lounge (Horizontal)',
        category: 'vip',
        description: 'Wide top concert banner + gold ribbon + details & QR strip.',
        posterUrl: '/uploads/seeded/concert-banner.jpg',
        bgColor: '#0c0a09',
        bgGradient: 'linear-gradient(145deg, #09090b 0%, #1f1708 100%)',
        borderColor: '#eab308',
        accentColor: '#fef08a',
        ribbonBg: '#271e09',
        ribbonText: '#fef08a',
        pillBg: 'rgba(234, 179, 8, 0.2)',
        extraStickers: [
            { id: 'stk_crown', type: 'sticker', stickerKey: 'vip_crown', x: 28, y: 215, width: 36, height: 36, zIndex: 8 }
        ]
    }),
    buildPortraitSplitPass({
        presetKey: 'season_pass',
        name: '3. 9-Day Season Pass (Portrait)',
        category: 'season',
        description: 'Crimson & gold multi-day season pass with top poster showcase.',
        posterUrl: '/uploads/seeded/garba-banner.jpg',
        bgColor: '#26040e',
        bgGradient: 'linear-gradient(160deg, #3b0416 0%, #140207 100%)',
        borderColor: '#fbbf24',
        accentColor: '#fef08a',
        ribbonBg: '#5A0117',
        ribbonText: '#fef08a',
        pillBg: 'rgba(251, 191, 36, 0.2)',
        defaultNote: 'All-Day Season Pass • Valid once daily across all event nights.',
        extraStickers: [
            { id: 'stk_sp', type: 'sticker', stickerKey: 'twin_sparkles', x: 26, y: 344, width: 36, height: 36, zIndex: 8 }
        ]
    }),
    buildHorizontalSplitPass({
        presetKey: 'concert_mobile',
        name: '4. Neon Music Night (Horizontal)',
        category: 'mobile',
        description: 'Electric purple top banner with glowing cyan bottom details.',
        posterUrl: '/uploads/seeded/concert-banner.jpg',
        bgColor: '#090b1f',
        bgGradient: 'linear-gradient(135deg, #090b1f 0%, #2e1065 100%)',
        borderColor: '#38bdf8',
        accentColor: '#7dd3fc',
        ribbonBg: '#1e1b4b',
        ribbonText: '#7dd3fc',
        pillBg: 'rgba(56, 189, 248, 0.2)',
        extraStickers: [
            { id: 'stk_music', type: 'sticker', stickerKey: 'music_notes', x: 756, y: 215, width: 36, height: 36, zIndex: 8 }
        ]
    }),
    buildPortraitSplitPass({
        presetKey: 'conference_badge',
        name: '5. Tech Summit Delegate (Portrait)',
        category: 'badge',
        description: 'Professional summit poster top + sleek midnight delegate bottom.',
        posterUrl: '/uploads/seeded/tech-summit-banner.jpg',
        bgColor: '#09111f',
        bgGradient: 'linear-gradient(160deg, #0f172a 0%, #060b16 100%)',
        borderColor: '#6366f1',
        accentColor: '#a5b4fc',
        ribbonBg: '#1e1b4b',
        ribbonText: '#e0e7ff',
        pillBg: 'rgba(99, 102, 241, 0.22)',
        defaultNote: 'Delegate Badge • Access to Keynote Hall & Expo Floor.'
    }),
    buildHorizontalSplitPass({
        presetKey: 'comedy_spotlight',
        name: '6. Comedy Club Spotlight (Horizontal)',
        category: 'classic',
        description: 'Warm spotlight stage banner with crisp gold & slate lower deck.',
        posterUrl: '/uploads/seeded/comedy-banner.jpg',
        bgColor: '#14110f',
        bgGradient: 'linear-gradient(135deg, #18181b 0%, #292014 100%)',
        borderColor: '#f59e0b',
        accentColor: '#fcd34d',
        ribbonBg: '#272013',
        ribbonText: '#fde047',
        pillBg: 'rgba(245, 158, 11, 0.2)',
        extraStickers: [
            { id: 'stk_mic', type: 'sticker', stickerKey: 'spotlight_mic', x: 26, y: 214, width: 38, height: 38, zIndex: 8 }
        ]
    }),
    buildPortraitSplitPass({
        presetKey: 'diwali_sparkles',
        name: '7. Diwali Fireworks Gala (Portrait)',
        category: 'vip',
        description: 'Festive celebration poster + sparkles & fireworks decoration.',
        posterUrl: '/uploads/seeded/garba-banner.jpg',
        bgColor: '#210a08',
        bgGradient: 'linear-gradient(160deg, #330d09 0%, #140504 100%)',
        borderColor: '#fb923c',
        accentColor: '#fde047',
        ribbonBg: '#45120a',
        ribbonText: '#fde047',
        pillBg: 'rgba(251, 146, 60, 0.22)',
        extraStickers: [
            { id: 'stk_fw', type: 'sticker', stickerKey: 'firework_burst', x: 18, y: 342, width: 40, height: 40, zIndex: 8 },
            { id: 'stk_ch', type: 'sticker', stickerKey: 'golden_chakri', x: 402, y: 342, width: 40, height: 40, zIndex: 8 }
        ]
    }),
    buildHorizontalSplitPass({
        presetKey: 'emerald_gala',
        name: '8. Emerald Carnival Gala (Horizontal)',
        category: 'season',
        description: 'Wide outdoor festival banner + emerald & champagne details.',
        posterUrl: '/uploads/seeded/food-art-fest.jpg',
        bgColor: '#041f18',
        bgGradient: 'linear-gradient(135deg, #022c22 0%, #051612 100%)',
        borderColor: '#10b981',
        accentColor: '#6ee7b7',
        ribbonBg: '#064e3b',
        ribbonText: '#a7f3d0',
        pillBg: 'rgba(16, 185, 129, 0.2)'
    }),
    buildPortraitSplitPass({
        presetKey: 'sunset_carnival',
        name: '9. Food & Art Mela (Portrait)',
        category: 'classic',
        description: 'Vibrant fair poster top + warm saffron details & crisp QR.',
        posterUrl: '/uploads/seeded/food-art-fest.jpg',
        bgColor: '#260b14',
        bgGradient: 'linear-gradient(160deg, #3b0d1e 0%, #1a060d 100%)',
        borderColor: '#f43f5e',
        accentColor: '#fda4af',
        ribbonBg: '#4c0519',
        ribbonText: '#fecdd3',
        pillBg: 'rgba(244, 63, 94, 0.22)',
        extraStickers: [
            { id: 'stk_pp', type: 'sticker', stickerKey: 'party_popper', x: 24, y: 344, width: 36, height: 36, zIndex: 8 }
        ]
    }),
    buildHorizontalSplitPass({
        presetKey: 'obsidian_club',
        name: '10. Corporate Summit Pro (Horizontal)',
        category: 'badge',
        description: 'Wide conference stage banner + clean executive pass strip.',
        posterUrl: '/uploads/seeded/tech-summit-banner.jpg',
        bgColor: '#09090b',
        bgGradient: 'linear-gradient(135deg, #09090b 0%, #0f172a 100%)',
        borderColor: '#3b82f6',
        accentColor: '#93c5fd',
        ribbonBg: '#172554',
        ribbonText: '#bfdbfe',
        pillBg: 'rgba(59, 130, 246, 0.2)',
        defaultNote: 'All-Sessions Summit Pass • Valid for workshops & networking.'
    })
];

async function ensurePresetTicketTemplates() {
    const existing = await TicketTemplate.find({ isDeleted: false }).sort({ isPreset: -1, createdAt: 1 }).lean();
    const existingKeys = new Set(existing.map((t) => t.presetKey).filter(Boolean));

    const missing = PRESET_TEMPLATES.filter((p) => !existingKeys.has(p.presetKey));
    if (missing.length > 0) {
        const hasDefault = existing.some((t) => t.isDefault);
        const docsToInsert = missing.map((m) => ({
            ...m,
            isDefault: hasDefault ? false : m.isDefault
        }));
        await TicketTemplate.insertMany(docsToInsert);
        return TicketTemplate.find({ isDeleted: false }).sort({ isPreset: -1, createdAt: 1 }).lean();
    }
    return existing;
}

module.exports = {
    PRESET_TEMPLATES,
    ensurePresetTicketTemplates
};
