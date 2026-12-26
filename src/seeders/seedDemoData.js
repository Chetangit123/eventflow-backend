const mongoose = require("mongoose");
const path = require("path");
const moment = require("moment-timezone");

const User = require("../models/User");
const Category = require("../models/Category");
const Event = require("../models/Event");
const EventSession = require("../models/EventSession");
const Vendor = require("../models/Vendor");
const EventVendor = require("../models/EventVendor");
const Expense = require("../models/Expense");
const EventTask = require("../models/EventTask");
const Banner = require("../models/Banner");
const Coupon = require("../models/Coupon");
const Inquiry = require("../models/Inquiry");
const TicketBooking = require("../models/TicketBooking");
const SiteSettings = require("../models/SiteSettings");
const ENVIRONMENT = require("../config/env");
const { ensurePresetTicketTemplates } = require("./defaultTicketTemplates");
const { generateTicketsForBooking } = require("../services/ticket.service");

const DEMO_PASSWORD = process.env.ADMIN_PASSWORD || "Developer123#";
const BASE_UPLOAD = ENVIRONMENT.IMAGE_FILE_PATH || "http://localhost:8080/uploads";

const DEFAULT_CATEGORIES = [
    { name: "Music & Concerts", description: "Live concerts, DJ nights, and music festivals", color: "#7c3aed", sortOrder: 1 },
    { name: "Cultural & Garba", description: "Navratri Garba, cultural nights, and traditional celebrations", color: "#db2777", sortOrder: 2 },
    { name: "Comedy & Theatre", description: "Stand-up comedy, plays, and open mic shows", color: "#d97706", sortOrder: 3 },
    { name: "Workshops & Conferences", description: "Tech talks, seminars, and hands-on workshops", color: "#0284c7", sortOrder: 4 },
    { name: "Sports & Fitness", description: "Marathons, tournaments, and wellness meetups", color: "#059669", sortOrder: 5 },
    { name: "Exhibitions & Fairs", description: "Food fests, flea markets, and expos", color: "#dc2626", sortOrder: 6 },
];

function dateUtcOffset(daysFromToday) {
    const istDateStr = moment().tz("Asia/Kolkata").add(daysFromToday, "days").format("YYYY-MM-DD");
    return new Date(`${istDateStr}T00:00:00.000Z`);
}

async function upsertUser({ name, email, phone, role, assignedGate = "Main Gate", assignedEvents = [], createdBy = null }) {
    let user = await User.findOne({ email: email.toLowerCase(), isDeleted: false }).select("+passwordHash");
    if (!user) {
        user = await User.create({
            name,
            email: email.toLowerCase(),
            phone,
            passwordHash: DEMO_PASSWORD,
            role,
            assignedGate,
            assignedEvents,
            createdBy,
            isVerified: true,
            isBlocked: false
        });
    } else {
        user.name = name;
        user.phone = phone;
        user.role = role;
        user.passwordHash = DEMO_PASSWORD;
        user.assignedGate = assignedGate;
        if (assignedEvents.length > 0) user.assignedEvents = assignedEvents;
        user.isVerified = true;
        user.isBlocked = false;
        await user.save();
    }
    return user;
}

async function seedDemoData() {
    try {
        await mongoose.connect(ENVIRONMENT.MONGO_URI);
        console.log("Connected to MongoDB:", ENVIRONMENT.MONGO_URI);

        // 1. Seed 5 Pre-seeded Ticket Templates
        const templates = await ensurePresetTicketTemplates();
        const tplByKey = Object.fromEntries(templates.map((t) => [t.presetKey, t]));
        console.log(`Ticket Templates verified: ${templates.length}`);

        // 2. Ensure SiteSettings
        await SiteSettings.findOneAndUpdate(
            { key: "global" },
            {
                $setOnInsert: {
                    key: "global",
                    siteName: "Eventify",
                    defaultEventSort: "live_newest",
                    showPastEvents: true
                }
            },
            { upsert: true, new: true }
        );

        // 3. Seed Categories
        const categoryMap = {};
        for (const cat of DEFAULT_CATEGORIES) {
            let doc = await Category.findOne({ name: { $regex: new RegExp(`^${cat.name}$`, "i") }, isDeleted: false });
            if (!doc) doc = await Category.create(cat);
            categoryMap[cat.name] = doc;
        }
        console.log("Event Categories ready:", Object.keys(categoryMap).length);

        // 4. Seed Role Users (All password: Developer123#)
        const superAdmin = await upsertUser({
            name: "Super Admin",
            email: ENVIRONMENT.ADMIN_EMAIL || "admin@yopmail.com",
            phone: "9876500000",
            role: "superadmin"
        });

        const manager1 = await upsertUser({
            name: "Rohan Mehta",
            email: "manager1@yopmail.com",
            phone: "9876500011",
            role: "event_manager",
            createdBy: superAdmin._id
        });
        const manager2 = await upsertUser({
            name: "Ananya Kapoor",
            email: "manager2@yopmail.com",
            phone: "9876500012",
            role: "event_manager",
            createdBy: superAdmin._id
        });

        const gatekeeper1 = await upsertUser({
            name: "Vikram Singh",
            email: "gatekeeper1@yopmail.com",
            phone: "9876500021",
            role: "gatekeeper",
            assignedGate: "Main Gate",
            createdBy: superAdmin._id
        });
        const gatekeeper2 = await upsertUser({
            name: "Suresh Nair",
            email: "gatekeeper2@yopmail.com",
            phone: "9876500022",
            role: "gatekeeper",
            assignedGate: "VIP Gate",
            createdBy: manager2._id
        });

        const user1 = await upsertUser({
            name: "Aarav Patel",
            email: "user1@yopmail.com",
            phone: "9876500031",
            role: "user"
        });
        const user2 = await upsertUser({
            name: "Priya Sharma",
            email: "user2@yopmail.com",
            phone: "9876500032",
            role: "user"
        });
        console.log("Role Users ready (password: Developer123#)");

        // 5. Image URLs stored in uploads/seeded/
        const img = {
            concert: `${BASE_UPLOAD}/seeded/concert-banner.jpg`,
            comedy: `${BASE_UPLOAD}/seeded/comedy-banner.jpg`,
            tech: `${BASE_UPLOAD}/seeded/tech-summit-banner.jpg`,
            garba: `${BASE_UPLOAD}/seeded/garba-banner.jpg`,
            foodFest: `${BASE_UPLOAD}/seeded/food-art-fest.jpg`,
            singer: `${BASE_UPLOAD}/seeded/artist-singer.jpg`,
            dj: `${BASE_UPLOAD}/seeded/artist-dj.jpg`,
            speaker: `${BASE_UPLOAD}/seeded/artist-speaker.jpg`,
        };

        // 6. Seed Events (mix of Single & Multi-Day/Multi-Session, Ongoing Live + Upcoming)
        const existingEventsCount = await Event.countDocuments({ isDeleted: false });
        let createdEvents = [];

        if (existingEventsCount === 0) {
            // Event 1: MULTI-DAY ONGOING LIVE CONCERT WEEKENDER (3 Days starting today)
            const ev1 = await Event.create({
                title: "Sonic Horizon Music Weekender",
                slug: "sonic-horizon-music-weekender",
                description: "Three nights of electrifying live bands, sunset electronic sets, indie showcases, and artisan food lounges under an open sky arena.",
                category: categoryMap["Music & Concerts"]._id,
                eventType: "multi_session",
                status: "published",
                venueName: "Jio World Garden",
                address: {
                    address: "Bandra Kurla Complex, Bandra East",
                    landmark: "Near Jio Drive-In",
                    city: "Mumbai",
                    state: "Maharashtra",
                    pincode: "400051",
                    country: "India",
                },
                banner: img.concert,
                images: [img.concert, img.foodFest],
                startDate: dateUtcOffset(0),
                endDate: dateUtcOffset(2),
                ticketPrefix: "SONIC",
                collectAttendeeDetailsPerTicket: true,
                enableSeasonPass: true,
                seasonPassPrice: 1999,
                maxTicketsPerBooking: 8,
                platformFeePercent: 5,
                checkInStartTime: "00:00",
                checkInEndTime: "23:59",
                highlights: [
                    "Live symphony & stadium LED production",
                    "Curated craft food & beverage courtyard",
                    "Dedicated Fan Pit & VIP Lounge deck",
                    "3-Day Season Pass option with express entry"
                ],
                faqs: [
                    { question: "Is re-entry allowed?", answer: "Single-entry per session day with wristband verification." },
                    { question: "Are Season Passes transferable?", answer: "No, Season Passes are tied to the registered pass holder." }
                ],
                allowCancellation: true,
                cancellationPolicy: "Up to 24 hours before event start.",
                enableWaitlist: true,
                isFeatured: true,
                isPinned: true,
                sortOrder: 1,
                budgetAmount: 850000,
                assignedManagers: [manager1._id],
                lineup: [
                    {
                        name: "Aarav Verma Live",
                        role: "Lead Acoustic & Indie Headliner",
                        bio: "Award-winning playback & indie vocalist performing a 90-minute live band set.",
                        photo: img.singer,
                        stage: "Main Arena Stage",
                        sessionDay: "Day 1 & Day 3",
                        startTime: "20:00",
                        endTime: "21:30",
                        sortOrder: 1
                    },
                    {
                        name: "DJ RayV",
                        role: "Electronic & Afro-House Producer",
                        bio: "High-energy sunset drops blended with custom laser visualizers.",
                        photo: img.dj,
                        stage: "Neon Pulse Stage",
                        sessionDay: "Day 2",
                        startTime: "21:00",
                        endTime: "23:00",
                        sortOrder: 2
                    }
                ],
                sponsors: [
                    { name: "SoundWave Audio", tier: "Title", stallNumber: "Main Pavilion", description: "Official acoustic & stage sound partner" },
                    { name: "BeanBrew Roasters", tier: "Stall Partner", stallNumber: "Stall F-04", description: "Artisanal cold brews & wood-fired snacks" }
                ],
                createdBy: superAdmin._id
            });

            const ev1Sessions = await EventSession.insertMany([
                {
                    event: ev1._id,
                    specialNameOfDay: "Day 1 — Acoustic Opening Night",
                    sessionOrder: 0,
                    date: dateUtcOffset(0),
                    startTime: "18:00",
                    endTime: "22:30",
                    pricePerTicket: 799,
                    totalCapacity: 500,
                    remainingCapacity: 500,
                    ticketTiers: [
                        { name: "General Standing", description: "Arena floor access", price: 799, totalCapacity: 300, remainingCapacity: 300, isVip: false, ticketTemplate: tplByKey.classic_pass?._id || null },
                        { name: "Fan Pit", description: "Front-of-stage barricade zone", price: 1499, totalCapacity: 140, remainingCapacity: 140, isVip: false, ticketTemplate: tplByKey.concert_mobile?._id || null },
                        { name: "VIP Lounge", description: "Elevated deck + complimentary lounge", price: 2999, totalCapacity: 60, remainingCapacity: 60, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                    ],
                    createdBy: superAdmin._id
                },
                {
                    event: ev1._id,
                    specialNameOfDay: "Day 2 — Electronic Drop Night",
                    sessionOrder: 1,
                    date: dateUtcOffset(1),
                    startTime: "18:30",
                    endTime: "23:00",
                    pricePerTicket: 899,
                    totalCapacity: 500,
                    remainingCapacity: 500,
                    ticketTiers: [
                        { name: "General Standing", price: 899, totalCapacity: 320, remainingCapacity: 320, isVip: false },
                        { name: "VIP Lounge", price: 2999, totalCapacity: 180, remainingCapacity: 180, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                    ],
                    createdBy: superAdmin._id
                },
                {
                    event: ev1._id,
                    specialNameOfDay: "Day 3 — Grand Glow Finale",
                    sessionOrder: 2,
                    date: dateUtcOffset(2),
                    startTime: "18:00",
                    endTime: "23:00",
                    pricePerTicket: 999,
                    totalCapacity: 600,
                    remainingCapacity: 600,
                    ticketTiers: [
                        { name: "General Standing", price: 999, totalCapacity: 400, remainingCapacity: 400, isVip: false },
                        { name: "VIP Lounge", price: 3299, totalCapacity: 200, remainingCapacity: 200, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                    ],
                    createdBy: superAdmin._id
                }
            ]);

            ev1.ticketTemplate = tplByKey.classic_pass?._id || null;
            ev1.seasonPassTemplate = tplByKey.season_pass?._id || null;
            await ev1.save();

            // Event 2: SINGLE EVENT LIVE TODAY — Stand-up Comedy Special
            const ev2 = await Event.create({
                title: "Laughter After Dark: Stand-Up Special",
                slug: "laughter-after-dark-standup",
                description: "An intimate evening of observational comedy, crowd work, and unscripted stories recorded live.",
                category: categoryMap["Comedy & Theatre"]._id,
                eventType: "single",
                status: "published",
                venueName: "Chowdiah Memorial Hall",
                address: { address: "Malleshwaram", city: "Bengaluru", state: "Karnataka", pincode: "560003" },
                banner: img.comedy,
                images: [img.comedy],
                startDate: dateUtcOffset(0),
                endDate: dateUtcOffset(0),
                ticketPrefix: "LAUGH",
                collectAttendeeDetailsPerTicket: false,
                maxTicketsPerBooking: 6,
                platformFeePercent: 5,
                checkInStartTime: "00:00",
                checkInEndTime: "23:59",
                highlights: [
                    "90 minutes of nonstop stand-up comedy",
                    "Front row Meet & Greet pass tier",
                    "Acoustically tuned auditorium seating"
                ],
                faqs: [
                    { question: "What is the age limit?", answer: "16+ audience recommended." }
                ],
                allowCancellation: true,
                cancellationPolicy: "Refundable up to 12 hours before showtime.",
                ticketTemplate: tplByKey.concert_mobile?._id || null,
                budgetAmount: 180000,
                assignedManagers: [manager2._id],
                lineup: [
                    {
                        name: "Raghav Chawla",
                        role: "Headlining Stand-Up Comic",
                        bio: "Known for sharp crowd work and sold-out club tours.",
                        photo: img.singer,
                        stage: "Main Auditorium",
                        startTime: "20:00",
                        endTime: "21:30",
                        sortOrder: 1
                    },
                    {
                        name: "Neha Krishnan",
                        role: "Guest Opener",
                        photo: img.speaker,
                        stage: "Main Auditorium",
                        startTime: "19:30",
                        endTime: "20:00",
                        sortOrder: 2
                    }
                ],
                sponsors: [
                    { name: "StageBrew Comedy Club", tier: "Partner", description: "Venue & comedy curations partner" }
                ],
                createdBy: manager2._id
            });

            const ev2Session = await EventSession.create({
                event: ev2._id,
                specialNameOfDay: "Main Show — 7:30 PM",
                date: dateUtcOffset(0),
                startTime: "19:30",
                endTime: "21:30",
                pricePerTicket: 499,
                totalCapacity: 300,
                remainingCapacity: 300,
                ticketTiers: [
                    { name: "Silver Balcony", price: 499, totalCapacity: 150, remainingCapacity: 150, isVip: false },
                    { name: "Gold Auditorium", price: 899, totalCapacity: 110, remainingCapacity: 110, isVip: false },
                    { name: "Front Row Meet & Greet", price: 1499, totalCapacity: 40, remainingCapacity: 40, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                ],
                createdBy: manager2._id
            });

            // Event 3: MULTI-DAY GARBA FESTIVAL (5 Upcoming Nights)
            const ev3 = await Event.create({
                title: "Navratri Raas Utsav — 5 Grand Nights",
                slug: "navratri-raas-utsav-5-nights",
                description: "Gujarat's signature traditional Dandiya & Garba arena featuring live folk orchestra, themed dress nights, and sprawling festive food village.",
                category: categoryMap["Cultural & Garba"]._id,
                eventType: "multi_session",
                status: "published",
                venueName: "GMDC Convention Ground",
                address: { address: "University Road, Memnagar", city: "Ahmedabad", state: "Gujarat", pincode: "380052" },
                banner: img.garba,
                images: [img.garba, img.foodFest],
                startDate: dateUtcOffset(5),
                endDate: dateUtcOffset(9),
                ticketPrefix: "RAAS",
                collectAttendeeDetailsPerTicket: true,
                enableSeasonPass: true,
                seasonPassPrice: 2299,
                maxTicketsPerBooking: 10,
                platformFeePercent: 5,
                checkInStartTime: "18:00",
                checkInEndTime: "23:45",
                highlights: [
                    "Live 25-piece folk orchestra & dhol troupe",
                    "Wooden dance floor & heritage mandap decor",
                    "Traditional Kutchi craft & Gujarati street-food bazaar",
                    "5-Night Season Pass with fast-track QR lane"
                ],
                allowCancellation: false,
                enableWaitlist: true,
                isFeatured: true,
                budgetAmount: 1200000,
                assignedManagers: [manager1._id],
                ticketTemplate: tplByKey.classic_pass?._id || null,
                seasonPassTemplate: tplByKey.season_pass?._id || null,
                lineup: [
                    {
                        name: "Kirtidan Folk Ensemble",
                        role: "Traditional Garba Vocalists",
                        photo: img.singer,
                        stage: "Central Raas Mandap",
                        sessionDay: "All 5 Nights",
                        startTime: "20:00",
                        endTime: "23:30",
                        sortOrder: 1
                    },
                    {
                        name: "DJ Krunal",
                        role: "Garba & Dhol Fusion",
                        photo: img.dj,
                        stage: "Central Raas Mandap",
                        sessionDay: "Night 3 & Night 5",
                        startTime: "22:30",
                        endTime: "23:45",
                        sortOrder: 2
                    }
                ],
                sponsors: [
                    { name: "Shree Ethnic Couture", tier: "Title", stallNumber: "Mandap Gate A", description: "Official Navratri attire & chaniya-choli partner" },
                    { name: "Kathiayawadi Rasoi", tier: "Stall Partner", stallNumber: "Food Zone #01", description: "Authentic festive snacks & thalis" }
                ],
                createdBy: superAdmin._id
            });

            const garbaThemes = [
                "Night 1 — Dholida Opening Night",
                "Night 2 — Heritage Folk Special",
                "Night 3 — Neon Dandiya Night",
                "Night 4 — Royal Mandap Garba",
                "Night 5 — Maha Aarti Finale"
            ];
            await EventSession.insertMany(
                garbaThemes.map((label, idx) => ({
                    event: ev3._id,
                    specialNameOfDay: label,
                    sessionOrder: idx,
                    date: dateUtcOffset(5 + idx),
                    startTime: "19:30",
                    endTime: "23:45",
                    pricePerTicket: 599,
                    totalCapacity: 1200,
                    remainingCapacity: 1200,
                    ticketTiers: [
                        { name: "Khelaiya Floor Pass", price: 599, totalCapacity: 950, remainingCapacity: 950, isVip: false },
                        { name: "VIP Gazebo & Lounge", price: 1499, totalCapacity: 250, remainingCapacity: 250, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                    ],
                    createdBy: superAdmin._id
                }))
            );

            // Event 4: UPCOMING SINGLE EVENT — Tech Conference (Free Student Tier + Badge Template)
            const ev4 = await Event.create({
                title: "FutureCraft AI & Builders Summit",
                slug: "futurecraft-ai-builders-summit",
                description: "Full-day conference for engineers, product founders, and designers covering applied AI agents, scalable architectures, and hands-on workshops.",
                category: categoryMap["Workshops & Conferences"]._id,
                eventType: "single",
                status: "published",
                venueName: "HICC Novotel Convention Centre",
                address: { address: "HITEC City", city: "Hyderabad", state: "Telangana", pincode: "500084" },
                banner: img.tech,
                images: [img.tech],
                startDate: dateUtcOffset(12),
                endDate: dateUtcOffset(12),
                ticketPrefix: "CONF",
                collectAttendeeDetailsPerTicket: true,
                maxTicketsPerBooking: 10,
                platformFeePercent: 5,
                highlights: [
                    "Keynote tracks + hands-on coding workshops",
                    "Networking lunch & startup demo booths",
                    "Printable conference lanyard QR badge"
                ],
                faqs: [
                    { question: "Are student passes really free?", answer: "Yes, Community Student Passes are 100% free RSVP with valid registration." }
                ],
                allowCancellation: true,
                cancellationPolicy: "Free cancellation up to 48 hours prior.",
                ticketTemplate: tplByKey.conference_badge?._id || null,
                budgetAmount: 550000,
                assignedManagers: [manager1._id],
                lineup: [
                    {
                        name: "Dr. Kavita Rao",
                        role: "VP of Applied AI, Keynote Speaker",
                        bio: "15+ years leading large-scale ML platforms and developer ecosystems.",
                        photo: img.speaker,
                        stage: "Auditorium A",
                        startTime: "10:00",
                        endTime: "11:15",
                        sortOrder: 1
                    }
                ],
                sponsors: [
                    { name: "CloudScale India", tier: "Gold", stallNumber: "Booth #B-02", description: "Cloud credits & architecture clinic" }
                ],
                createdBy: superAdmin._id
            });

            await EventSession.create({
                event: ev4._id,
                specialNameOfDay: "Full Day Conference",
                date: dateUtcOffset(12),
                startTime: "09:30",
                endTime: "18:00",
                pricePerTicket: 0,
                totalCapacity: 400,
                remainingCapacity: 400,
                ticketTiers: [
                    { name: "Community Student RSVP", description: "Free entry to all main keynotes", price: 0, totalCapacity: 150, remainingCapacity: 150, isVip: false },
                    { name: "Builder All-Track Pass", description: "Workshops + Lunch + Swag kit", price: 1299, totalCapacity: 200, remainingCapacity: 200, isVip: false },
                    { name: "Executive VIP Lounge", description: "Speaker dinner & reserved seating", price: 3499, totalCapacity: 50, remainingCapacity: 50, isVip: true, ticketTemplate: tplByKey.vip_gold?._id || null },
                ],
                createdBy: superAdmin._id
            });

            // Event 5: UPCOMING MULTI-DAY LIFESTYLE, FOOD & INDIE FEST
            const ev5 = await Event.create({
                title: "Sunkissed Food, Art & Indie Music Mela",
                slug: "sunkissed-food-art-mela",
                description: "Weekend open-air celebration featuring 40+ pop-up kitchen stalls, independent artists, pottery workshops, and twilight live music.",
                category: categoryMap["Exhibitions & Fairs"]._id,
                eventType: "multi_session",
                status: "published",
                venueName: "Mahalaxmi Lawns",
                address: { address: "Nagar Road, Viman Nagar", city: "Pune", state: "Maharashtra", pincode: "411014" },
                banner: img.foodFest,
                images: [img.foodFest, img.concert],
                startDate: dateUtcOffset(18),
                endDate: dateUtcOffset(19),
                ticketPrefix: "MELA",
                collectAttendeeDetailsPerTicket: false,
                enableSeasonPass: true,
                seasonPassPrice: 499,
                maxTicketsPerBooking: 10,
                platformFeePercent: 5,
                highlights: [
                    "40+ Gourmet food & dessert pop-ups",
                    "Live indie bands every evening at 6 PM",
                    "Pet-friendly open lawn seating"
                ],
                ticketTemplate: tplByKey.classic_pass?._id || null,
                budgetAmount: 420000,
                assignedManagers: [manager2._id],
                sponsors: [
                    { name: "Artisan Pottery Collective", tier: "Stall Partner", stallNumber: "Craft Tent #C-03" }
                ],
                createdBy: manager2._id
            });

            await EventSession.insertMany([
                {
                    event: ev5._id,
                    specialNameOfDay: "Saturday Twilight Carnival",
                    sessionOrder: 0,
                    date: dateUtcOffset(18),
                    startTime: "15:00",
                    endTime: "22:30",
                    pricePerTicket: 299,
                    totalCapacity: 800,
                    remainingCapacity: 800,
                    ticketTiers: [
                        { name: "Entry Only Pass", price: 299, totalCapacity: 600, remainingCapacity: 600, isVip: false },
                        { name: "Food Tasting + VIP Lounge", price: 999, totalCapacity: 200, remainingCapacity: 200, isVip: true }
                    ],
                    createdBy: manager2._id
                },
                {
                    event: ev5._id,
                    specialNameOfDay: "Sunday Sunset Edition",
                    sessionOrder: 1,
                    date: dateUtcOffset(19),
                    startTime: "15:00",
                    endTime: "22:30",
                    pricePerTicket: 299,
                    totalCapacity: 800,
                    remainingCapacity: 800,
                    createdBy: manager2._id
                }
            ]);

            createdEvents = [ev1, ev2, ev3, ev4, ev5];

            // Assign events cleanly to Managers & Gatekeepers
            manager1.assignedEvents = [ev1._id, ev3._id, ev4._id];
            await manager1.save();
            manager2.assignedEvents = [ev2._id, ev5._id];
            await manager2.save();

            gatekeeper1.assignedEvents = [ev1._id, ev3._id, ev4._id];
            await gatekeeper1.save();
            gatekeeper2.assignedEvents = [ev2._id, ev3._id, ev5._id];
            await gatekeeper2.save();

            // 7. Hero Banners CMS
            await Banner.insertMany([
                {
                    title: "Sonic Horizon Music Weekender",
                    subtitle: "3 Nights of Live Indie Bands, Electronic Drops & VIP Lounges in Mumbai",
                    tag: "Live Now • Multi-Day Festival",
                    imageUrl: img.concert,
                    ctaLabel: "Book Passes Now",
                    ctaHref: `/events/view-details?eventId=${ev1._id}`,
                    event: ev1._id,
                    sortOrder: 1,
                    isActive: true
                },
                {
                    title: "Navratri Raas Utsav — 5 Nights",
                    subtitle: "Book individual night passes or save with our 5-Night Season Pass",
                    tag: "Featured Cultural Festival",
                    imageUrl: img.garba,
                    ctaLabel: "Grab Garba Passes",
                    ctaHref: `/events/view-details?eventId=${ev3._id}`,
                    event: ev3._id,
                    sortOrder: 2,
                    isActive: true
                }
            ]);

            // 8. Global Vendors + Event Assignments + Expenses
            const vendors = await Vendor.insertMany([
                {
                    name: "LumenPro Audio & Line Array",
                    companyName: "LumenPro Entertainment Pvt Ltd",
                    category: "Sound & Lights",
                    contactPerson: "Harshvardhan Joshi",
                    phone: "9820112233",
                    email: "bookings@lumenpro.local",
                    city: "Mumbai",
                    notes: "JBL VTX line array + DMX lighting rig",
                    createdBy: superAdmin._id
                },
                {
                    name: "Royal Mandap & Stage Craft",
                    companyName: "Royal Decorators LLP",
                    category: "Stage & Decor",
                    contactPerson: "Kishan Desai",
                    phone: "9825114455",
                    email: "kishan@royalstage.local",
                    city: "Ahmedabad",
                    createdBy: superAdmin._id
                },
                {
                    name: "Saffron Spice Event Catering",
                    companyName: "Saffron Hospitality",
                    category: "Catering",
                    contactPerson: "Meenakshi Iyer",
                    phone: "9845116677",
                    email: "catering@saffronspice.local",
                    city: "Bengaluru",
                    createdBy: manager2._id
                },
                {
                    name: "Aegis Crowd & VIP Security",
                    companyName: "Aegis Guard Services",
                    category: "Security",
                    contactPerson: "Rajendra Chauhan",
                    phone: "9811118899",
                    email: "ops@aegissec.local",
                    city: "Mumbai",
                    createdBy: superAdmin._id
                },
                {
                    name: "ShutterCraft Live Media",
                    companyName: "ShutterCraft Studios",
                    category: "Photography & Video",
                    contactPerson: "Devika Nair",
                    phone: "9890223344",
                    email: "hello@shuttercraft.local",
                    city: "Pune",
                    createdBy: superAdmin._id
                },
                {
                    name: "Urban Tent & Truss Rentals",
                    companyName: "Urban Structures",
                    category: "Tent & Venue",
                    contactPerson: "Farhan Shaikh",
                    phone: "9822334455",
                    email: "rent@urbantent.local",
                    city: "Mumbai",
                    createdBy: superAdmin._id
                }
            ]);

            const assign1 = await EventVendor.create({
                event: ev1._id,
                vendor: vendors[0]._id,
                serviceRole: "Main Arena Sound & Moving Heads Rig",
                contractAmount: 240000,
                advancePaid: 140000,
                status: "confirmed",
                syncToExpenses: true,
                notes: "Load-in 10 AM Day 1",
                createdBy: superAdmin._id
            });
            const assign2 = await EventVendor.create({
                event: ev1._id,
                vendor: vendors[3]._id,
                serviceRole: "24 Gate Guards + VIP Lounge Bouncers",
                contractAmount: 85000,
                advancePaid: 85000,
                status: "confirmed",
                syncToExpenses: true,
                createdBy: superAdmin._id
            });
            const assign3 = await EventVendor.create({
                event: ev3._id,
                vendor: vendors[1]._id,
                serviceRole: "Heritage Mandap & Wooden Raas Floor",
                contractAmount: 380000,
                advancePaid: 150000,
                status: "booked",
                syncToExpenses: true,
                createdBy: superAdmin._id
            });
            const assign4 = await EventVendor.create({
                event: ev2._id,
                vendor: vendors[2]._id,
                serviceRole: "VIP Green Room & Meet-and-Greet Hospitality",
                contractAmount: 35000,
                advancePaid: 35000,
                status: "completed",
                syncToExpenses: true,
                createdBy: manager2._id
            });

            // Expenses (synced vendor payouts + direct organizer expenses)
            await Expense.insertMany([
                {
                    event: ev1._id,
                    eventVendor: assign1._id,
                    title: `Vendor: ${vendors[0].name} (Main Arena Sound)`,
                    category: "Vendor Payouts",
                    amount: 240000,
                    paidAmount: 140000,
                    paymentMethod: "bank_transfer",
                    expenseDate: dateUtcOffset(-2),
                    createdBy: superAdmin._id
                },
                {
                    event: ev1._id,
                    eventVendor: assign2._id,
                    title: `Vendor: ${vendors[3].name} (Security Team)`,
                    category: "Security",
                    amount: 85000,
                    paidAmount: 85000,
                    paymentMethod: "bank_transfer",
                    expenseDate: dateUtcOffset(-1),
                    createdBy: superAdmin._id
                },
                {
                    event: ev1._id,
                    title: "Jio World Garden Venue Booking",
                    category: "Venue",
                    amount: 320000,
                    paidAmount: 320000,
                    paymentMethod: "bank_transfer",
                    expenseDate: dateUtcOffset(-7),
                    createdBy: superAdmin._id
                },
                {
                    event: ev1._id,
                    title: "Instagram & Outdoor Hoarding Campaign",
                    category: "Marketing",
                    amount: 65000,
                    paidAmount: 65000,
                    paymentMethod: "card",
                    expenseDate: dateUtcOffset(-4),
                    createdBy: manager1._id
                },
                {
                    event: ev2._id,
                    eventVendor: assign4._id,
                    title: `Vendor: ${vendors[2].name} (Green Room Hospitality)`,
                    category: "Catering",
                    amount: 35000,
                    paidAmount: 35000,
                    paymentMethod: "upi",
                    expenseDate: dateUtcOffset(-1),
                    createdBy: manager2._id
                },
                {
                    event: ev2._id,
                    title: "Headliner Performance Fee",
                    category: "Artist Fees",
                    amount: 95000,
                    paidAmount: 50000,
                    paymentMethod: "bank_transfer",
                    expenseDate: dateUtcOffset(-3),
                    createdBy: manager2._id
                },
                {
                    event: ev3._id,
                    eventVendor: assign3._id,
                    title: `Vendor: ${vendors[1].name} (Mandap & Floor)`,
                    category: "Vendor Payouts",
                    amount: 380000,
                    paidAmount: 150000,
                    paymentMethod: "bank_transfer",
                    expenseDate: dateUtcOffset(-2),
                    createdBy: superAdmin._id
                },
                {
                    event: ev3._id,
                    title: "Police, Fire & Loudspeakers NOC",
                    category: "Permits & Licenses",
                    amount: 28000,
                    paidAmount: 28000,
                    paymentMethod: "upi",
                    expenseDate: dateUtcOffset(-1),
                    createdBy: manager1._id
                },
                {
                    event: ev4._id,
                    title: "Lanyards, ID Badges & Standee Printing",
                    category: "Printing",
                    amount: 24000,
                    paidAmount: 12000,
                    paymentMethod: "upi",
                    expenseDate: dateUtcOffset(-1),
                    createdBy: manager1._id
                }
            ]);

            // 9. Prep Tasks Checklists
            await EventTask.insertMany([
                { event: ev1._id, title: "Fire NOC & Sound Decibel Clearance", category: "Permits", priority: "urgent", status: "done", assignedToName: "Rohan Mehta", dueDate: dateUtcOffset(-1), createdBy: superAdmin._id },
                { event: ev1._id, title: "Line-Array Soundcheck & Wireless Mic Test", category: "Production", priority: "high", status: "done", assignedToName: "Harshvardhan (LumenPro)", dueDate: dateUtcOffset(0), createdBy: manager1._id },
                { event: ev1._id, title: "QR Scanner Tablet & Gatekeeper Briefing", category: "Check-In", priority: "high", status: "in_progress", assignedToName: "Vikram Singh", dueDate: dateUtcOffset(0), createdBy: manager1._id },
                { event: ev2._id, title: "Audition Spotlights & Chair Layout Check", category: "Venue", priority: "medium", status: "done", assignedToName: "Ananya Kapoor", dueDate: dateUtcOffset(0), createdBy: manager2._id },
                { event: ev3._id, title: "Confirm 5-Night Wooden Raas Dance Floor Installation", category: "Stage", priority: "high", status: "todo", assignedToName: "Kishan Desai", dueDate: dateUtcOffset(3), createdBy: superAdmin._id },
                { event: ev4._id, title: "Upload Keynote Slide Decks & Speaker Badges", category: "Program", priority: "medium", status: "todo", assignedToName: "Rohan Mehta", dueDate: dateUtcOffset(10), createdBy: manager1._id },
            ]);

            // 10. Promo Codes
            await Coupon.insertMany([
                { code: "WELCOME10", description: "10% off on your booking (up to ₹300)", discountType: "percentage", discountValue: 10, maxDiscountAmount: 300, minOrderAmount: 300, isActive: true, createdBy: superAdmin._id },
                { code: "FEST250", description: "₹250 flat off on orders ₹1000+", discountType: "flat", discountValue: 250, minOrderAmount: 1000, usageLimit: 200, isActive: true, createdBy: superAdmin._id },
                { code: "GARBA15", description: "15% Early Bird on Navratri Raas Utsav", discountType: "percentage", discountValue: 15, maxDiscountAmount: 500, event: ev3._id, isActive: true, createdBy: manager1._id },
            ]);

            // 11. Sample Inquiries
            await Inquiry.insertMany([
                {
                    name: "Karan Malhotra",
                    email: "karan.corp@example.com",
                    phone: "9820012345",
                    organization: "FinTech Labs India",
                    event: ev1._id,
                    inquiryType: "group_booking",
                    attendeeCount: 25,
                    message: "Looking for 25 VIP Lounge passes for our engineering team offsite.",
                    status: "new"
                },
                {
                    name: "Meera Crafts Guild",
                    email: "stalls@meeracrafts.example.com",
                    phone: "9870054321",
                    organization: "Meera Handlooms",
                    event: ev3._id,
                    inquiryType: "stall",
                    attendeeCount: 4,
                    message: "Interested in booking a 10x10 handloom stall inside the Garba food & craft bazaar.",
                    status: "contacted"
                }
            ]);

            // 12. Sample Paid Bookings + Generated PNG & PDF Tickets for user1@yopmail.com
            const firstSession1 = ev1Sessions[0];
            const vipTier1 = firstSession1.ticketTiers.find((t) => t.isVip);

            const sampleBooking1 = await TicketBooking.create({
                user: user1._id,
                event: ev1._id,
                eventSession: firstSession1._id,
                quantity: 2,
                attendeeDetails: [
                    { name: "Aarav Patel", phone: "9876500031" },
                    { name: "Meera Patel", phone: "9876500099" }
                ],
                pricePerTicket: 2999,
                ticketSubtotal: 5998,
                discountAmount: 0,
                tierId: vipTier1?._id || null,
                tierName: vipTier1?.name || "VIP Lounge",
                platformFee: 300,
                totalAmount: 6298,
                currency: "INR",
                paymentMethod: "razorpay",
                paymentStatus: "paid",
                paymentProcessedUsing: "verify-api",
                ticketStatus: "pending",
                isVipTicket: true,
                validForAllDays: false
            });

            const sampleBooking2 = await TicketBooking.create({
                user: user1._id,
                event: ev2._id,
                eventSession: ev2Session._id,
                quantity: 1,
                attendeeDetails: [{ name: "Aarav Patel", phone: "9876500031" }],
                pricePerTicket: 899,
                ticketSubtotal: 899,
                discountAmount: 0,
                tierId: ev2Session.ticketTiers[1]?._id || null,
                tierName: "Gold Auditorium",
                platformFee: 45,
                totalAmount: 944,
                currency: "INR",
                paymentMethod: "razorpay",
                paymentStatus: "paid",
                paymentProcessedUsing: "verify-api",
                ticketStatus: "pending",
                isVipTicket: false,
                validForAllDays: false
            });

            await EventSession.updateOne(
                { _id: firstSession1._id, "ticketTiers._id": vipTier1._id },
                { $inc: { remainingCapacity: -2, "ticketTiers.$.remainingCapacity": -2 } }
            );
            await EventSession.updateOne(
                { _id: ev2Session._id, "ticketTiers._id": ev2Session.ticketTiers[1]._id },
                { $inc: { remainingCapacity: -1, "ticketTiers.$.remainingCapacity": -1 } }
            );

            await generateTicketsForBooking(sampleBooking1._id);
            await generateTicketsForBooking(sampleBooking2._id);

            console.log(`Seeded ${createdEvents.length} events, banners, vendors, expenses, tasks, coupons, inquiries, and generated sample PNG/PDF QR tickets!`);
        } else {
            console.log(`Skipping Event/Vendor/Expense creation because ${existingEventsCount} events already exist.`);
        }

        await mongoose.connection.close();
        console.log("Demo data seeding complete!");
        process.exit(0);
    } catch (error) {
        console.error("Demo seeding failed:", error);
        await mongoose.connection.close().catch(() => {});
        process.exit(1);
    }
}

seedDemoData();
