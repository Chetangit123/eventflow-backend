const STICKER_CATALOG = [
    // Stars & Sparkles
    {
        key: 'gold_star',
        label: 'Gold Star',
        category: 'stars',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gs1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient></defs><polygon points="32,4 40.5,21.5 59.8,24.3 45.9,37.8 49.2,57 32,48 14.8,57 18.1,37.8 4.2,24.3 23.5,21.5" fill="url(#gs1)" stroke="#fef08a" stroke-width="2" stroke-linejoin="round"/><circle cx="24" cy="24" r="3" fill="#ffffff" opacity="0.7"/></svg>`
    },
    {
        key: 'twin_sparkles',
        label: 'Sparkles',
        category: 'stars',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M26 6 L30 22 L46 26 L30 30 L26 46 L22 30 L6 26 L22 22 Z" fill="#fde047" stroke="#f59e0b" stroke-width="1.5" stroke-linejoin="round"/><path d="M48 34 L50.5 43.5 L60 46 L50.5 48.5 L48 58 L45.5 48.5 L36 46 L45.5 43.5 Z" fill="#f9a8d4" stroke="#ec4899" stroke-width="1.5" stroke-linejoin="round"/><circle cx="48" cy="14" r="3" fill="#38bdf8"/></svg>`
    },
    {
        key: 'neon_starburst',
        label: 'Star Burst',
        category: 'stars',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><polygon points="32,3 38,20 55,11 45,27 61,34 44,40 53,56 36,46 29,61 24,45 8,53 18,37 3,30 20,24 11,9 27,19" fill="#fbbf24" stroke="#fffbeb" stroke-width="1.5"/><circle cx="32" cy="32" r="9" fill="#ef4444"/><circle cx="32" cy="32" r="4" fill="#fef08a"/></svg>`
    },
    {
        key: 'star_cluster',
        label: 'Glow Stars',
        category: 'stars',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><polygon points="22,8 26,18 37,19 28,26 31,37 22,31 13,37 16,26 7,19 18,18" fill="#fde047"/><polygon points="48,16 51,23 58,24 53,29 54,36 48,32 42,36 43,29 38,24 45,23" fill="#38bdf8"/><polygon points="36,36 39,43 47,44 41,49 43,57 36,53 29,57 31,49 25,44 33,43" fill="#f472b6"/></svg>`
    },

    // Crackers & Fireworks
    {
        key: 'firework_burst',
        label: 'Fireworks',
        category: 'crackers',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><g stroke-linecap="round" stroke-width="3"><line x1="32" y1="32" x2="32" y2="7" stroke="#fde047"/><line x1="32" y1="32" x2="32" y2="57" stroke="#f43f5e"/><line x1="32" y1="32" x2="7" y2="32" stroke="#38bdf8"/><line x1="32" y1="32" x2="57" y2="32" stroke="#a855f7"/><line x1="32" y1="32" x2="14" y2="14" stroke="#fb923c"/><line x1="32" y1="32" x2="50" y2="50" stroke="#fde047"/><line x1="32" y1="32" x2="50" y2="14" stroke="#34d399"/><line x1="32" y1="32" x2="14" y2="50" stroke="#f472b6"/></g><circle cx="32" cy="7" r="3" fill="#fff"/><circle cx="57" cy="32" r="3" fill="#fff"/><circle cx="14" cy="14" r="2.5" fill="#fde047"/><circle cx="50" cy="14" r="2.5" fill="#34d399"/><circle cx="14" cy="50" r="2.5" fill="#f472b6"/><circle cx="50" cy="50" r="2.5" fill="#fde047"/><circle cx="32" cy="32" r="6" fill="#ffffff"/></svg>`
    },
    {
        key: 'golden_chakri',
        label: 'Chakri Cracker',
        category: 'crackers',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="26" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 4"/><circle cx="32" cy="32" r="18" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-dasharray="6 3"/><path d="M32 32 C32 24,42 24,42 32 C42 42,20 42,20 30 C20 18,48 16,48 34" fill="none" stroke="#fde047" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="32" r="4" fill="#ef4444"/><polygon points="10,12 13,17 18,17 14,20 15,25 10,22 5,25 6,20 2,17 7,17" fill="#fde047"/><polygon points="54,44 56,48 60,48 57,51 58,55 54,52 50,55 51,51 48,48 52,48" fill="#fb923c"/></svg>`
    },
    {
        key: 'sky_rocket',
        label: 'Sky Rocket',
        category: 'crackers',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M18 44 L8 58 M24 46 L17 59 M15 39 L5 46" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/><line x1="22" y1="42" x2="10" y2="54" stroke="#94a3b8" stroke-width="2.5"/><g transform="rotate(45 36 28)"><rect x="27" y="18" width="18" height="24" rx="2" fill="#e11d48" stroke="#fecdd3" stroke-width="1.5"/><rect x="27" y="25" width="18" height="6" fill="#fde047"/><polygon points="36,4 48,18 24,18" fill="#f59e0b" stroke="#fef08a" stroke-width="1.5"/></g><circle cx="11" cy="53" r="3" fill="#fb923c"/></svg>`
    },
    {
        key: 'party_popper',
        label: 'Party Popper',
        category: 'crackers',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><polygon points="8,56 22,26 38,42" fill="#f59e0b" stroke="#fef08a" stroke-width="2" stroke-linejoin="round"/><line x1="15" y1="41" x2="29" y2="49" stroke="#e11d48" stroke-width="3"/><path d="M32 24 C38 14,48 16,52 10" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><path d="M40 34 C48 28,54 32,58 26" fill="none" stroke="#f472b6" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="12" r="3.5" fill="#fde047"/><circle cx="52" cy="20" r="3" fill="#34d399"/><polygon points="48,40 51,45 56,45 52,48 53,53 48,50 43,53 44,48 40,45 45,45" fill="#a855f7"/></svg>`
    },
    {
        key: 'sparkler_stick',
        label: 'Sparkler',
        category: 'crackers',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><line x1="10" y1="54" x2="38" y2="26" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/><line x1="25" y1="39" x2="38" y2="26" stroke="#f59e0b" stroke-width="5" stroke-linecap="round"/><g stroke="#fde047" stroke-width="2.5" stroke-linecap="round"><line x1="38" y1="26" x2="38" y2="8"/><line x1="38" y1="26" x2="56" y2="26"/><line x1="38" y1="26" x2="51" y2="13"/><line x1="38" y1="26" x2="25" y2="13"/><line x1="38" y1="26" x2="51" y2="39"/><line x1="38" y1="26" x2="22" y2="26"/></g><circle cx="38" cy="26" r="5" fill="#ffffff"/></svg>`
    },

    // Celebration, Culture & Music
    {
        key: 'vip_crown',
        label: 'VIP Crown',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><polygon points="8,48 12,20 24,33 32,14 40,33 52,20 56,48" fill="#f59e0b" stroke="#fef08a" stroke-width="2" stroke-linejoin="round"/><rect x="10" y="48" width="44" height="7" rx="3" fill="#d97706" stroke="#fde047" stroke-width="1.5"/><circle cx="12" cy="18" r="3.5" fill="#fde047"/><circle cx="32" cy="12" r="4" fill="#fde047"/><circle cx="52" cy="18" r="3.5" fill="#fde047"/><circle cx="32" cy="39" r="3.5" fill="#ef4444"/></svg>`
    },
    {
        key: 'glowing_diya',
        label: 'Festive Diya',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M32 8 C39 18,40 27,32 32 C24 27,25 18,32 8 Z" fill="#fde047" stroke="#fb923c" stroke-width="1.5"/><path d="M32 16 C35 21,35 26,32 29 C29 26,29 21,32 16 Z" fill="#ffffff"/><path d="M10 34 C10 48,20 54,32 54 C44 54,54 48,54 34 Z" fill="#b45309" stroke="#fbbf24" stroke-width="2"/><ellipse cx="32" cy="34" rx="22" ry="5" fill="#f59e0b" stroke="#fef08a" stroke-width="1.5"/></svg>`
    },
    {
        key: 'music_notes',
        label: 'Music Vibe',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M24 44 V16 L52 10 V38" fill="none" stroke="#c084fc" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="24" y1="24" x2="52" y2="18" stroke="#38bdf8" stroke-width="4"/><circle cx="18" cy="46" r="8" fill="#ec4899" stroke="#fbcfe8" stroke-width="2"/><circle cx="46" cy="40" r="8" fill="#8b5cf6" stroke="#ddd6fe" stroke-width="2"/></svg>`
    },
    {
        key: 'bunting_flags',
        label: 'Festival Flags',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M4 16 Q32 28 60 16" fill="none" stroke="#fef08a" stroke-width="2.5"/><polygon points="8,18 20,21 12,35" fill="#ec4899"/><polygon points="22,22 34,23 27,38" fill="#38bdf8"/><polygon points="36,23 48,21 43,38" fill="#fde047"/><polygon points="48,20 58,17 55,33" fill="#34d399"/></svg>`
    },
    {
        key: 'spotlight_mic',
        label: 'Stage Mic',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect x="24" y="10" width="16" height="26" rx="8" fill="#cbd5e1" stroke="#f8fafc" stroke-width="2"/><line x1="24" y1="22" x2="40" y2="22" stroke="#64748b" stroke-width="2"/><path d="M18 26 C18 38,46 38,46 26" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round"/><line x1="32" y1="36" x2="32" y2="54" stroke="#f59e0b" stroke-width="3"/><line x1="22" y1="54" x2="42" y2="54" stroke="#fde047" stroke-width="3" stroke-linecap="round"/></svg>`
    },
    {
        key: 'heart_confetti',
        label: 'Heart Glow',
        category: 'party',
        svg: `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><path d="M32 54 C32 54 8 39 8 22 C8 14 14 9 21 9 C26 9 30 12 32 16 C34 12 38 9 43 9 C50 9 56 14 56 22 C56 39 32 54 32 54 Z" fill="#f43f5e" stroke="#fecdd3" stroke-width="2"/><circle cx="20" cy="20" r="3" fill="#ffffff" opacity="0.6"/></svg>`
    }
];

const STICKER_MAP = new Map(STICKER_CATALOG.map((s) => [s.key, s]));

function getStickerSvg(stickerKey) {
    return STICKER_MAP.get(stickerKey)?.svg || STICKER_MAP.get('gold_star').svg;
}

module.exports = {
    STICKER_CATALOG,
    getStickerSvg
};
