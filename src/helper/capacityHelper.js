const mongoose = require("mongoose");
const EventSession = require("../models/EventSession");

/**
 * Atomically reserves capacity on an EventSession (and optional TicketTier).
 * Returns the updated session doc, or null if capacity is insufficient.
 */
async function reserveCapacity({ sessionId, tierId = null, quantity }) {
    const qty = Number(quantity);
    if (tierId && mongoose.isValidObjectId(tierId)) {
        return EventSession.findOneAndUpdate(
            {
                _id: sessionId,
                isDeleted: false,
                remainingCapacity: { $gte: qty },
                ticketTiers: {
                    $elemMatch: {
                        _id: new mongoose.Types.ObjectId(tierId),
                        isActive: true,
                        remainingCapacity: { $gte: qty }
                    }
                }
            },
            {
                $inc: {
                    remainingCapacity: -qty,
                    "ticketTiers.$[t].remainingCapacity": -qty
                }
            },
            {
                new: true,
                arrayFilters: [{ "t._id": new mongoose.Types.ObjectId(tierId) }]
            }
        );
    }

    return EventSession.findOneAndUpdate(
        {
            _id: sessionId,
            isDeleted: false,
            remainingCapacity: { $gte: qty }
        },
        {
            $inc: { remainingCapacity: -qty }
        },
        { new: true }
    );
}

/**
 * Restores capacity on an EventSession (and optional TicketTier), clamped at totalCapacity.
 */
async function releaseCapacity({ sessionId, tierId = null, quantity }) {
    const qty = Number(quantity);
    if (!sessionId || !qty || qty <= 0) return;

    const sessionDoc = await EventSession.findById(sessionId);
    if (!sessionDoc) return;

    sessionDoc.remainingCapacity = Math.min(
        sessionDoc.totalCapacity,
        (sessionDoc.remainingCapacity || 0) + qty
    );

    if (tierId && Array.isArray(sessionDoc.ticketTiers)) {
        const tier = sessionDoc.ticketTiers.id(tierId);
        if (tier) {
            tier.remainingCapacity = Math.min(
                tier.totalCapacity,
                (tier.remainingCapacity || 0) + qty
            );
        }
    }

    await sessionDoc.save();
}

module.exports = { reserveCapacity, releaseCapacity };
