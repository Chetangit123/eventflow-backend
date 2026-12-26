const mongoose = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { isValidId } = require('../utils/helper');

/**
 * Resolves accessible Event ObjectIds for the given authenticated user.
 * Returns null when unrestricted (e.g. superadmin, public, or superadmin-created gatekeeper with no event restriction).
 */
async function getAccessibleEventIds(user) {
    if (!user || user.role === 'superadmin') return null;

    if (user.role === 'event_manager') {
        const assignedFromProfile = Array.isArray(user.assignedEvents)
            ? user.assignedEvents.filter((id) => isValidId(id)).map((id) => new mongoose.Types.ObjectId(id))
            : [];

        const events = await Event.find({
            isDeleted: false,
            $or: [
                { createdBy: user._id },
                { assignedManagers: user._id },
                ...(assignedFromProfile.length ? [{ _id: { $in: assignedFromProfile } }] : [])
            ]
        }).select('_id').lean();

        const idSet = new Set(events.map((e) => String(e._id)));
        assignedFromProfile.forEach((id) => idSet.add(String(id)));
        return [...idSet].map((id) => new mongoose.Types.ObjectId(id));
    }

    if (user.role === 'gatekeeper') {
        if (Array.isArray(user.assignedEvents) && user.assignedEvents.length > 0) {
            return user.assignedEvents
                .filter((id) => isValidId(id))
                .map((id) => new mongoose.Types.ObjectId(id));
        }
        if (user.createdBy) {
            const creator = await User.findById(user.createdBy).select('role assignedEvents').lean();
            if (creator && creator.role === 'event_manager') {
                return getAccessibleEventIds({
                    _id: creator._id,
                    role: 'event_manager',
                    assignedEvents: creator.assignedEvents || []
                });
            }
        }
        return null;
    }

    return null;
}

/**
 * Asserts the user may access or mutate a specific eventId.
 */
async function assertEventAccess(user, eventId) {
    if (!eventId || !isValidId(eventId)) {
        throw new AppError('Valid eventId is required', 400);
    }
    const accessible = await getAccessibleEventIds(user);
    if (accessible === null) return true;

    const allowed = accessible.some((id) => String(id) === String(eventId));
    if (!allowed) {
        throw new AppError('You do not have permission to access this event', 403);
    }
    return true;
}

/**
 * Builds an event filter value (`ObjectId` or `{ $in: [...] }` or `undefined`) combining optional query `eventId` and role scoping.
 */
async function resolveScopedEventFilter(user, requestedEventId = null) {
    if (requestedEventId) {
        await assertEventAccess(user, requestedEventId);
        return new mongoose.Types.ObjectId(requestedEventId);
    }
    const accessible = await getAccessibleEventIds(user);
    if (accessible === null) return undefined;
    return { $in: accessible };
}

module.exports = {
    getAccessibleEventIds,
    assertEventAccess,
    resolveScopedEventFilter
};
