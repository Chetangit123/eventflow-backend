const nodemailer = require("nodemailer");
const ENVIRONMENT = require("../config/env");

const hasSmtpConfig = Boolean(ENVIRONMENT.SMTP_USER && ENVIRONMENT.SMTP_PASS);

const transporter = hasSmtpConfig
    ? nodemailer.createTransport({
        host: ENVIRONMENT.SMTP_HOST || "smtp.gmail.com",
        port: Number(ENVIRONMENT.SMTP_PORT) || 587,
        secure: false,
        auth: {
            user: ENVIRONMENT.SMTP_USER,
            pass: ENVIRONMENT.SMTP_PASS,
        },
    })
    : null;

async function sendMail({ to, subject, text, template, attachments }) {
    try {
        if (!transporter) {
            console.log(`📧 [Local Dev Mail Skipped - No SMTP configured] To: ${to} | Subject: ${subject}`);
            return { success: true, simulated: true };
        }

        const mailOptions = {
            from: `"Event Platform" <${ENVIRONMENT.SMTP_USER}>`,
            to,
            subject,
            text,
            html: template,
            attachments,
        };

        const info = await transporter.sendMail(mailOptions);
        console.log("Email sent:", info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error("Error sending email:", error.message || error);
        return { success: false, error };
    }
}

module.exports = sendMail;
