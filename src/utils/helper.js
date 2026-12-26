const mongoose = require("mongoose");

function isValidId(id) {
    return mongoose.isValidObjectId(id);
}

function generateTicketId(eventCode = "EVT") {
    const year = new Date().getFullYear();
    const randomNum = Math.floor(10000 + Math.random() * 90000);
    return `${String(eventCode || "EVT").toUpperCase()}-${year}-${randomNum}`;
}

function generateEventCode(title = "") {
    const clean = String(title || "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase();
    return (clean.slice(0, 4) || "EVT");
}

function formatTime24to12(time24) {
    if (!time24) return "";
    const [hourStr, minute] = String(time24).split(":");
    let hour = parseInt(hourStr, 10);
    if (isNaN(hour)) return time24;
    const ampm = hour >= 12 ? "PM" : "AM";
    hour = hour % 12;
    if (hour === 0) hour = 12;
    return `${hour}:${minute || "00"} ${ampm}`;
}

function capitalizeWords(str) {
    if (!str) return "";
    return str
        .toLowerCase()
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

module.exports = {
    isValidId,
    generateTicketId,
    generateEventCode,
    formatTime24to12,
    capitalizeWords,
};
