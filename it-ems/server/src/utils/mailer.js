const nodemailer = require('nodemailer');
const logger = require('./logger');

const transporter = nodemailer.createTransport({
  jsonTransport: true,
});

async function sendMail({ to, subject, text, html }) {
  try {
    const info = await transporter.sendMail({
      from: '"TechNova IT-EMS" <noreply@technova.com>',
      to,
      subject,
      text,
      html,
    });
    logger.info(`[DEV MAIL] To: ${to} | Subject: ${subject} | Body: ${text}`);
    return info;
  } catch (err) {
    logger.warn(`Email log failed: ${err.message}`);
    return null;
  }
}

module.exports = { sendMail };
