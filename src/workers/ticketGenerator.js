const cron = require("node-cron");
const mongoose = require("mongoose");
const TicketBooking = require("../models/TicketBooking");
const { generateTicketsForBooking } = require("../services/ticket.service");
const { releaseCapacity } = require("../helper/capacityHelper");
const sendMail = require("../utils/sendMail");
const ENVIRONMENT = require("../config/env");

const MAX_RETRIES = 3;
const ADMIN_EMAIL = ENVIRONMENT.ADMIN_EMAIL || "superadmin@yopmail.com";
const PROCESSING_STALE_MINUTES = 15;
let isProcessingQueue = false;

async function releaseExpiredSeatLocks() {
  const now = new Date();
  while (true) {
    const expired = await TicketBooking.findOneAndUpdate(
      {
        paymentStatus: "pending",
        seatLockExpiresAt: { $ne: null, $lte: now },
      },
      {
        $set: {
          paymentStatus: "failed",
          ticketStatus: "cancelled",
          seatLockExpiresAt: null,
          notes: "Seat reservation expired after 10 minutes",
        },
      },
      { new: true }
    );
    if (!expired) break;
    await releaseCapacity({
      sessionId: expired.eventSession,
      tierId: expired.tierId,
      quantity: expired.quantity,
    });
  }
}

async function processPendingTickets() {
  if (mongoose.connection.readyState !== 1 || isProcessingQueue) {
    return;
  }
  isProcessingQueue = true;

  try {
    let processed = 0;

    while (processed < 5) {
      const now = new Date();
      const staleCutoff = new Date(
        now.getTime() - PROCESSING_STALE_MINUTES * 60 * 1000
      );

      const booking = await TicketBooking.findOneAndUpdate(
        {
          paymentStatus: "paid",
          $or: [
            { ticketStatus: { $in: ["pending", "retrying", "failed"] } },
            { ticketStatus: "processing", processingAt: { $lte: staleCutoff } },
          ],
        },
        { $set: { ticketStatus: "processing", processingAt: now } },
        { new: true, sort: { updatedAt: 1 } }
      );

      if (!booking) break;

      try {
        const result = await generateTicketsForBooking(booking._id);

        if (!result.success) {
          const nextRetry = (booking.retryCount || 0) + 1;
          const willRetry = nextRetry < MAX_RETRIES;

          await TicketBooking.updateOne(
            { _id: booking._id },
            {
              $set: {
                ticketStatus: willRetry ? "retrying" : "failed",
                lastError:
                  result.errors?.map((e) => e.error).join("; ") ||
                  "Ticket generation failed",
                processingAt: null,
              },
              ...(willRetry ? { $inc: { retryCount: 1 } } : {}),
            }
          );

          if (!willRetry) {
            await sendMail({
              to: ADMIN_EMAIL,
              subject: `Ticket Generation Failed (Booking ${booking._id})`,
              text: `Booking failed after ${MAX_RETRIES} retries.`,
            });
          }
        } else {
          await TicketBooking.updateOne(
            { _id: booking._id },
            {
              $set: {
                lastError: null,
                processingAt: null,
                retryCount: booking.retryCount || 0,
              },
            }
          );
        }
      } catch (err) {
        const nextRetry = (booking.retryCount || 0) + 1;
        const willRetry = nextRetry < MAX_RETRIES;

        await TicketBooking.updateOne(
          { _id: booking._id },
          {
            $set: {
              ticketStatus: willRetry ? "retrying" : "failed",
              lastError: err.message || String(err),
              processingAt: null,
            },
            ...(willRetry ? { $inc: { retryCount: 1 } } : {}),
          }
        );

        if (!willRetry) {
          await sendMail({
            to: ADMIN_EMAIL,
            subject: `Ticket Generation Failed (Booking ${booking._id})`,
            text: `Booking ${booking._id} failed: ${err.message}`,
          });
        }
      }

      processed++;
    }
  } catch (outerErr) {
    console.error("Worker loop error:", outerErr);
  } finally {
    isProcessingQueue = false;
  }
}

cron.schedule("*/20 * * * * *", async () => {
  if (mongoose.connection.readyState !== 1) {
    return;
  }

  try {
    await releaseExpiredSeatLocks();
  } catch (lockErr) {
    console.error("Seat lock sweep error:", lockErr.message);
  }

  await processPendingTickets();
});

module.exports = {
  processPendingTickets,
  releaseExpiredSeatLocks,
};
