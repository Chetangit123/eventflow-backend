const QRCode = require("qrcode");
const path = require("path");
const fs = require("fs");
const puppeteer = require("puppeteer");
const { v4: uuidv4 } = require("uuid");
const TicketBooking = require("../models/TicketBooking");
const TicketTemplate = require("../models/TicketTemplate");
const SiteSettings = require("../models/SiteSettings");
const sendMail = require("../utils/sendMail");
const { thanksMailToUser } = require("../emailTemplates/thanksMailTemplate");
const { formatTime24to12, generateEventCode, isValidId } = require("../utils/helper");
const { renderTemplateHtml } = require("../helper/ticketTemplateRenderer");
const { ensurePresetTicketTemplates } = require("../seeders/defaultTicketTemplates");

const TICKETS_DIR = path.resolve(process.cwd(), "uploads", "tickets");

async function generateTicketId(eventCode = "EVT") {
    const year = new Date().getFullYear();
    const uniqueId = uuidv4().split("-")[0].toUpperCase();
    return `${String(eventCode).toUpperCase()}-${year}-${uniqueId}`;
}

function formatDateRange(startDate, endDate) {
    const opts = { day: "2-digit", month: "short", year: "numeric" };
    const startStr = new Date(startDate).toLocaleDateString("en-GB", opts);
    if (!endDate) return startStr;
    const endStr = new Date(endDate).toLocaleDateString("en-GB", opts);
    return startStr === endStr ? startStr : `${startStr} – ${endStr}`;
}

async function launchBrowser() {
    const launchOpts = {
        headless: "new",
        args: ["--no-sandbox", "--disable-setuid-sandbox"]
    };
    if (process.platform === "linux" && fs.existsSync("/snap/bin/chromium")) {
        launchOpts.executablePath = "/snap/bin/chromium";
    }
    return puppeteer.launch(launchOpts);
}

async function renderPageToOutputs({ browser, html, width, height, pngAbsPath = null, pdfAbsPath = null, returnFormat = null }) {
    const page = await browser.newPage();
    try {
        await page.setViewport({ width: width + 20, height: height + 30, deviceScaleFactor: 2 });
        await page.setContent(html, { waitUntil: "networkidle0" }).catch(() => page.setContent(html, { waitUntil: "load" }));

        if (returnFormat === "pdf") {
            return await page.pdf({
                width: `${width + 20}px`,
                height: `${height + 24}px`,
                printBackground: true,
                margin: { top: "10px", right: "10px", bottom: "10px", left: "10px" }
            });
        }

        const cardElement = await page.$("#ticket-card");
        if (returnFormat === "png") {
            return cardElement
                ? await cardElement.screenshot({ type: "png" })
                : await page.screenshot({ type: "png", fullPage: true });
        }

        if (pngAbsPath) {
            if (cardElement) {
                await cardElement.screenshot({ path: pngAbsPath, type: "png" });
            } else {
                await page.screenshot({ path: pngAbsPath, type: "png", fullPage: true });
            }
        }
        if (pdfAbsPath) {
            await page.pdf({
                path: pdfAbsPath,
                width: `${width + 20}px`,
                height: `${height + 24}px`,
                printBackground: true,
                margin: { top: "10px", right: "10px", bottom: "10px", left: "10px" }
            });
        }
    } finally {
        await page.close().catch(() => {});
    }
}

async function resolveBookingTemplate({ booking, eventData, sessionData, settings }) {
    await ensurePresetTicketTemplates();

    const candidateIds = [];
    if (booking.tierId && Array.isArray(sessionData?.ticketTiers)) {
        const tier = sessionData.ticketTiers.find((t) => String(t._id) === String(booking.tierId));
        if (tier?.ticketTemplate && isValidId(tier.ticketTemplate)) {
            candidateIds.push(tier.ticketTemplate);
        }
    }
    if (booking.validForAllDays && eventData?.seasonPassTemplate && isValidId(eventData.seasonPassTemplate)) {
        candidateIds.push(eventData.seasonPassTemplate);
    }
    if (eventData?.ticketTemplate && isValidId(eventData.ticketTemplate)) {
        candidateIds.push(eventData.ticketTemplate);
    }
    if (settings?.defaultTicketTemplateId && isValidId(settings.defaultTicketTemplateId)) {
        candidateIds.push(settings.defaultTicketTemplateId);
    }

    for (const tid of candidateIds) {
        const doc = await TicketTemplate.findOne({ _id: tid, isDeleted: false }).lean();
        if (doc) return doc;
    }

    const fallbackPresetKey = booking.isVipTicket
        ? "vip_gold"
        : booking.validForAllDays
            ? "season_pass"
            : "classic_pass";

    return (
        (await TicketTemplate.findOne({ presetKey: fallbackPresetKey, isDeleted: false }).lean()) ||
        (await TicketTemplate.findOne({ isDefault: true, isDeleted: false }).lean()) ||
        (await TicketTemplate.findOne({ isDeleted: false }).lean())
    );
}

exports.renderTicketPreviewBuffer = async ({ templateDoc, data, format = "png" }) => {
    const { html, width, height } = renderTemplateHtml(templateDoc, data);
    const browser = await launchBrowser();
    try {
        return await renderPageToOutputs({
            browser,
            html,
            width,
            height,
            returnFormat: format === "pdf" ? "pdf" : "png"
        });
    } finally {
        await browser.close().catch(() => {});
    }
};

exports.generateTicketsForBooking = async (bookingId) => {
    const booking = await TicketBooking.findById(bookingId)
        .populate("event")
        .populate("eventSession")
        .populate("user");

    if (!booking) throw new Error("Booking not found");

    if (booking.ticketStatus === "confirmed" && booking.tickets?.length === booking.quantity) {
        return { success: true, skipped: true, reason: "already_confirmed" };
    }

    const eventData = booking.event;
    const sessionData = booking.eventSession;
    const user = booking.user;
    const settings = await SiteSettings.findOne({ key: "global" }).lean();
    const templateDoc = await resolveBookingTemplate({ booking, eventData, sessionData, settings });

    if (!fs.existsSync(TICKETS_DIR)) fs.mkdirSync(TICKETS_DIR, { recursive: true });

    const tickets = [];
    const perTicketErrors = [];
    const eventPrefix = eventData?.ticketPrefix || generateEventCode(eventData?.title || "EVT");
    const hasPerTicketDetails = booking.attendeeDetails?.length === booking.quantity;
    const baseAttendee = booking.attendeeDetails?.[0] || { name: user?.name || "Guest", phone: "", email: "" };

    let browser;
    try {
        browser = await launchBrowser();

        for (let i = 0; i < booking.quantity; i++) {
            const ticketId = await generateTicketId(eventPrefix);
            const guest = hasPerTicketDetails
                ? booking.attendeeDetails[i]
                : {
                    name: booking.quantity > 1 ? `${baseAttendee.name} (${i + 1})` : baseAttendee.name,
                    phone: baseAttendee.phone || "",
                    email: baseAttendee.email || ""
                };

            try {
                const qrPayload = {
                    ticketId,
                    attendeeName: guest.name,
                    eventName: eventData?.title || "Event",
                    dateTime: `${sessionData?.date} | ${sessionData?.startTime}-${sessionData?.endTime}`
                };

                const qrImage = await QRCode.toDataURL(JSON.stringify(qrPayload), {
                    errorCorrectionLevel: "H",
                    margin: 1,
                    width: 300,
                    color: { dark: "#000000", light: "#ffffff" }
                });

                const passLabel = booking.tierName
                    ? booking.tierName.toUpperCase()
                    : booking.isVipTicket
                        ? "VIP ALL-ACCESS PASS"
                        : booking.validForAllDays
                            ? "SEASON / ALL-DAYS PASS"
                            : eventData?.eventType === "multi_session" && sessionData?.specialNameOfDay
                                ? sessionData.specialNameOfDay
                                : "EVENT ENTRY PASS";

                const dateText = (booking.isVipTicket || booking.validForAllDays)
                    ? formatDateRange(eventData?.startDate, eventData?.endDate)
                    : formatDateRange(sessionData?.date || eventData?.startDate);

                const timeText = `${formatTime24to12(sessionData?.startTime) || "TBA"}${sessionData?.endTime ? ` – ${formatTime24to12(sessionData.endTime)}` : ""}`;
                const priceNum = Number(booking.pricePerTicket || 0);
                const priceText = priceNum === 0 ? "FREE ENTRY" : `${booking.currency || "INR"} ${priceNum}`;

                const { html, width, height } = renderTemplateHtml(templateDoc, {
                    eventTitle: eventData?.title || "Event",
                    attendeeName: guest.name,
                    ticketId,
                    dateText,
                    timeText,
                    venueText: `${eventData?.venueName || ""}${eventData?.address?.city ? `, ${eventData.address.city}` : ""}`,
                    passLabel,
                    tierName: booking.tierName || passLabel,
                    gate: booking.isVipTicket ? "VIP Gate" : "Main Gate",
                    priceText,
                    siteName: settings?.siteName || "Eventify",
                    logoUrl: settings?.logoUrl || "",
                    qrCode: qrImage
                });

                const pngFileName = `${ticketId}.png`;
                const pdfFileName = `${ticketId}.pdf`;
                const pngAbsPath = path.join(TICKETS_DIR, pngFileName);
                const pdfAbsPath = path.join(TICKETS_DIR, pdfFileName);

                await renderPageToOutputs({
                    browser,
                    html,
                    width,
                    height,
                    pngAbsPath,
                    pdfAbsPath
                });

                tickets.push({
                    ticketId,
                    qrImage,
                    qrData: JSON.stringify(qrPayload),
                    imagePath: `/uploads/tickets/${pngFileName}`,
                    pdfPath: `/uploads/tickets/${pdfFileName}`,
                    attendeeName: guest.name,
                    attendeePhone: guest.phone || "",
                    attendeeEmail: guest.email || "",
                    tierName: booking.tierName || passLabel,
                    status: "generated",
                    isVipTicket: !!booking.isVipTicket,
                    validForAllDays: !!booking.validForAllDays
                });
            } catch (err) {
                perTicketErrors.push({ ticketId, attendee: guest.name, error: err.message });
                tickets.push({
                    ticketId,
                    attendeeName: guest.name,
                    status: "failed",
                    error: err.message
                });
            }
        }
    } finally {
        if (browser) {
            await browser.close().catch(() => {});
        }
    }

    const allGenerated = tickets.every(t => t.status === "generated");
    booking.tickets = tickets;
    booking.ticketStatus = allGenerated ? "confirmed" : "failed";
    await booking.save();

    const generatedTickets = tickets.filter(t => t.status === "generated");
    if (generatedTickets.length > 0 && user?.email) {
        const attachments = [];
        for (const t of generatedTickets) {
            const pdfFull = path.join(TICKETS_DIR, `${t.ticketId}.pdf`);
            const pngFull = path.join(TICKETS_DIR, `${t.ticketId}.png`);
            if (fs.existsSync(pdfFull)) attachments.push({ filename: `${t.ticketId}.pdf`, path: pdfFull });
            if (fs.existsSync(pngFull)) attachments.push({ filename: `${t.ticketId}.png`, path: pngFull });
        }

        const emailTemplate = thanksMailToUser({
            name: user.name || "Guest",
            eventName: eventData?.title || "Event",
            eventDate: sessionData?.date || eventData?.startDate || new Date(),
            eventTime: `${formatTime24to12(sessionData?.startTime) || ""}`,
            venue: eventData?.venueName || "",
            ticketIds: generatedTickets.map(t => t.ticketId)
        });

        await sendMail({
            to: user.email,
            subject: `Your Tickets for ${eventData?.title || "Event"}`,
            text: "Your event tickets (PNG & PDF) are attached.",
            template: emailTemplate,
            attachments
        });
    }

    return {
        success: allGenerated,
        errors: perTicketErrors
    };
};
