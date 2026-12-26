const mongoose = require('mongoose');
const { Schema } = mongoose;

const DEFAULT_SECTIONS = [
    { id: 'hero', label: 'Hero Banner', enabled: true, title: '', subtitle: '', order: 0 },
    { id: 'trust_badges', label: 'Why Choose Us (Highlights)', enabled: true, title: 'Why Book With Us', subtitle: '', order: 1 },
    { id: 'events', label: 'Live & Upcoming Events', enabled: true, title: 'Live & Upcoming Events', subtitle: 'Curated Lineup', order: 2 },
    { id: 'categories', label: 'Event Categories', enabled: true, title: 'Explore by Category', subtitle: '', order: 3 },
    { id: 'promo_banner', label: 'Promo / CTA Banner', enabled: true, title: 'Bringing a Team, Family, or Sponsor Group?', subtitle: 'Request bulk tickets, VIP tables, brand sponsorships, or event stalls directly with our team.', order: 4 },
    { id: 'sponsors', label: 'Sponsors & Partners Strip', enabled: true, title: 'Our Partners', subtitle: '', order: 5 },
    { id: 'reviews', label: 'Testimonials / Reviews', enabled: true, title: 'Loved by Attendees', subtitle: 'Community Voices', order: 6 },
    { id: 'about', label: 'About / Story Section', enabled: true, title: 'Built for Every Celebration & Live Experience', subtitle: 'Our Story', order: 7 },
];

const DEFAULT_ANNOUNCEMENTS = [
    { text: 'Discover Live Concerts, Cultural Nights & Workshops Near You', link: '/events' },
    { text: 'Instant QR Passes Delivered via PNG, PDF & Email', link: '/events' },
    { text: 'Host or Partner With Us — Get in Touch Today', link: '/contact' },
];

const DEFAULT_TRUST_BADGES = [
    { icon: 'QrCode', title: 'Instant Digital Passes', desc: 'Receive PNG & PDF QR tickets immediately' },
    { icon: 'ShieldCheck', title: 'Verified Entry', desc: 'Tamper-proof gate scanning for every guest' },
    { icon: 'Ticket', title: 'Flexible Formats', desc: 'Single shows, VIP tiers & multi-day season passes' },
    { icon: 'Sparkles', title: 'Curated Lineups', desc: 'Concerts, festivals, comedy & workshops' },
];

const DEFAULT_REVIEWS = [
    {
        text: 'Booking passes for all 9 nights took less than a minute, and having both PNG and PDF tickets in my wallet made entry super smooth.',
        name: 'Priya S.',
        event: 'Navratri Garba Season Pass',
        rating: 5,
    },
    {
        text: 'Booked VIP passes for our whole team — QR scanning at the gate took seconds with zero queue confusion.',
        name: 'Rahul M.',
        event: 'Live Music Concert',
        rating: 5,
    },
    {
        text: "Loved being able to enter each guest's name separately on their ticket and share them right away.",
        name: 'Neha P.',
        event: 'Weekend Comedy Night',
        rating: 5,
    },
];

const DEFAULT_FAQS = [
    {
        category: 'General',
        question: 'What types of events can I book on this platform?',
        answer: 'You can discover and book tickets for single-evening concerts, comedy shows, workshops, and multi-day cultural festivals like Navratri Garba or conferences.',
    },
    {
        category: 'Tickets & Check-In',
        question: 'In what format will I receive my tickets?',
        answer: 'Every confirmed booking generates QR passes in both PNG image and printable PDF formats, attached to your confirmation email and available in My Tickets.',
    },
    {
        category: 'Tickets & Check-In',
        question: 'Can I book passes for all days of a multi-day festival?',
        answer: 'Yes! Multi-session events support individual day bookings as well as all-days Season Passes when enabled by the organizer.',
    },
    {
        category: 'Payments & Cancellations',
        question: 'Are cancellations or refunds supported?',
        answer: 'Cancellation availability depends on each event’s policy shown on the Event Details page before booking.',
    },
];

const SiteSettingsSchema = new Schema({
    key: { type: String, unique: true, default: 'global' },

    // Brand & Theme
    siteName: { type: String, default: 'Eventify' },
    tagline: { type: String, default: 'Discover & Book Unforgettable Events' },
    logoUrl: { type: String, default: '' },
    footerLogoUrl: { type: String, default: '' },
    faviconUrl: { type: String, default: '' },
    primaryColor: { type: String, default: '#5A0117' },
    accentColor: { type: String, default: '#D97706' },

    // Event Ordering & Default Ticket Template
    defaultEventSort: {
        type: String,
        enum: ['live_newest', 'manual', 'date_asc', 'newest'],
        default: 'live_newest'
    },
    showPastEvents: { type: Boolean, default: true },
    defaultTicketTemplateId: { type: Schema.Types.ObjectId, ref: 'TicketTemplate', default: null },

    // Announcement Bar
    announcementEnabled: { type: Boolean, default: true },
    announcements: {
        type: [{ text: String, link: { type: String, default: '/events' } }],
        default: () => DEFAULT_ANNOUNCEMENTS
    },

    // Homepage Sections Order & Visibility
    sections: {
        type: [{
            id: { type: String, required: true },
            label: String,
            enabled: { type: Boolean, default: true },
            title: { type: String, default: '' },
            subtitle: { type: String, default: '' },
            order: { type: Number, default: 0 }
        }],
        default: () => DEFAULT_SECTIONS
    },

    // Trust / Highlights Bar
    trustBadges: {
        type: [{ icon: { type: String, default: 'Sparkles' }, title: String, desc: String }],
        default: () => DEFAULT_TRUST_BADGES
    },

    // Promo CTA Banner
    promoBanner: {
        tag: { type: String, default: 'Corporate & Group Passes' },
        title: { type: String, default: 'Bringing a Team, Family, or Sponsor Group?' },
        subtitle: { type: String, default: 'Request bulk tickets, VIP tables, brand sponsorships, or event stalls directly with our team.' },
        primaryBtnLabel: { type: String, default: 'Request Group Booking' },
        primaryBtnLink: { type: String, default: '/contact?type=group_booking' },
        secondaryBtnLabel: { type: String, default: 'Explore Events' },
        secondaryBtnLink: { type: String, default: '/events' },
    },

    // Global Partners Strip (optional override; empty uses bundled defaults)
    partnerLogos: {
        type: [{ name: String, imageUrl: String, link: { type: String, default: '' } }],
        default: []
    },

    // Testimonials
    reviews: {
        type: [{ name: String, event: String, text: String, rating: { type: Number, default: 5 } }],
        default: () => DEFAULT_REVIEWS
    },

    // About / Story Section & Dedicated Page
    aboutSection: {
        badge: { type: String, default: 'Our Story' },
        title: { type: String, default: 'Built for Every Celebration & Live Experience' },
        description: {
            type: String,
            default: 'From intimate acoustic concerts and comedy nights to grand multi-day cultural festivals and conferences, we connect audiences with unforgettable live events. Every pass comes with instant QR delivery, transparent pricing, and effortless gate check-in.'
        },
        journeyText: {
            type: String,
            default: 'We make event planning and ticketing effortless for organizers and joyful for guests — supporting single concerts, multi-day festivals, workshops, corporate summits, and community gatherings.'
        },
        imageUrl: { type: String, default: '/assets/images/taal_home_about_us.jpg' },
    },

    // Configurable FAQs
    faqs: {
        type: [{ category: { type: String, default: 'General' }, question: String, answer: String }],
        default: () => DEFAULT_FAQS
    },

    // Contact, Social & Footer
    supportEmail: { type: String, default: 'support@events.local' },
    supportPhone: { type: String, default: '' },
    whatsappNumber: { type: String, default: '' },
    officeAddress: { type: String, default: 'India' },
    mapLink: { type: String, default: '' },
    socialLinks: {
        instagram: { type: String, default: '' },
        facebook: { type: String, default: '' },
        youtube: { type: String, default: '' },
        twitter: { type: String, default: '' },
        linkedin: { type: String, default: '' },
    },
    footer: {
        description: {
            type: String,
            default: 'Your destination for live concerts, cultural nights, festivals, workshops, and seamless QR pass booking.'
        },
        tagline: { type: String, default: 'Seamless tickets, unforgettable experiences' },
        copyrightText: { type: String, default: '' },
        showNewsletter: { type: Boolean, default: true },
    },
}, { timestamps: true });

module.exports = mongoose.model('SiteSettings', SiteSettingsSchema);
module.exports.DEFAULT_SECTIONS = DEFAULT_SECTIONS;
