const mongoose = require("mongoose");
const User = require("../models/User");
const Category = require("../models/Category");
const SiteSettings = require("../models/SiteSettings");
const ENVIRONMENT = require("../config/env");
const { ensurePresetTicketTemplates } = require("./defaultTicketTemplates");

const DEFAULT_CATEGORIES = [
    { name: "Music & Concerts", description: "Live concerts, DJ nights, and music festivals", color: "#7c3aed", sortOrder: 1 },
    { name: "Cultural & Garba", description: "Navratri Garba, cultural nights, and traditional celebrations", color: "#db2777", sortOrder: 2 },
    { name: "Comedy & Theatre", description: "Stand-up comedy, plays, and open mic shows", color: "#d97706", sortOrder: 3 },
    { name: "Workshops & Conferences", description: "Tech talks, seminars, and hands-on workshops", color: "#0284c7", sortOrder: 4 },
    { name: "Sports & Fitness", description: "Marathons, tournaments, and wellness meetups", color: "#059669", sortOrder: 5 },
    { name: "Exhibitions & Fairs", description: "Food fests, flea markets, and expos", color: "#dc2626", sortOrder: 6 },
];

async function seedAdmin() {
    try {
        await mongoose.connect(ENVIRONMENT.MONGO_URI);

        const adminEmail = ENVIRONMENT.ADMIN_EMAIL || "admin@yopmail.com";
        const adminPassword = ENVIRONMENT.ADMIN_PASSWORD || "Developer123#";

        let admin = await User.findOne({ email: adminEmail }).select("+passwordHash");

        if (admin) {
            admin.passwordHash = adminPassword;
            admin.role = "superadmin";
            admin.isVerified = true;
            admin.isBlocked = false;
            admin.isDeleted = false;
            await admin.save();
            console.log(`Superadmin synced: ${adminEmail}`);
        } else {
            admin = await User.create({
                name: "Super Admin",
                email: adminEmail,
                passwordHash: adminPassword,
                role: "superadmin",
                isVerified: true
            });
            console.log(`Superadmin created: ${adminEmail}`);
        }

        await SiteSettings.findOneAndUpdate(
            { key: "global" },
            { $setOnInsert: { key: "global", defaultEventSort: "live_newest", showPastEvents: true } },
            { upsert: true, new: true }
        );
        console.log("SiteSettings ensured (defaultEventSort: live_newest)");

        for (const cat of DEFAULT_CATEGORIES) {
            const existing = await Category.findOne({
                name: { $regex: new RegExp(`^${cat.name}$`, "i") },
                isDeleted: false
            });
            if (!existing) {
                await Category.create(cat);
            }
        }
        console.log("Default event categories seeded");

        await ensurePresetTicketTemplates();
        console.log("5 pre-seeded Ticket Templates ensured");

        await mongoose.connection.close();
    } catch (error) {
        console.error("Error seeding local database:", error);
        await mongoose.connection.close();
        process.exit(1);
    }
}

seedAdmin();
