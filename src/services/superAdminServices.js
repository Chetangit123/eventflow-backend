const welcomeEventManager = require("../emailTemplates/welcomeEventManager");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const sendMail = require("../utils/sendMail");
const QueryBuilder = require("./queryBuilder");
const { isValidId } = require("../utils/helper");

class SuperAdminServices {
    static async createGatekeeper({ name, email, phone, password, creatorId, assignedEvents = [], assignedGate = "Main Gate" }) {
        let qb = new QueryBuilder(User);
        let existingUser = await qb.findOne({ email }).exec();
        if (existingUser) {
            throw new AppError("User with this email already exists", 400);
        }

        const validEvents = [...new Set((Array.isArray(assignedEvents) ? assignedEvents : []).filter((id) => isValidId(id)))];

        const user = await new QueryBuilder(User)
            .create({
                name,
                email,
                phone,
                passwordHash: password,
                role: "gatekeeper",
                assignedEvents: validEvents,
                assignedGate: assignedGate || "Main Gate",
                isVerified: true,
                createdBy: creatorId
            })
            .exec();

        let template = welcomeEventManager({ name, email, password, role: "gatekeeper" });
        sendMail({
            to: email,
            subject: "Welcome to the Event Management Team 🎉",
            template: template
        });

        const populated = await User.findById(user._id)
            .populate("assignedEvents", "title startDate endDate")
            .lean();
        return populated || user;
    }
}

module.exports = SuperAdminServices;
