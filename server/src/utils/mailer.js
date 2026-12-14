const nodemailer = require('nodemailer');
const { smtp } = require('../config/env');

let transporter = null;
if (smtp.host) {
  transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
}

// Returns true if the email was really sent, false if SMTP is not configured
// (in that case the email is printed in the terminal so you can test locally).
async function sendMail({ to, subject, text }) {
  if (!transporter) {
    console.log(`\n[MAIL - SMTP not configured, printed instead of sent]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return false;
  }
  const info = await transporter.sendMail({ from: smtp.from || smtp.user, to, subject, text });
console.log('MAIL RESULT:', {
  accepted: info.accepted,
  rejected: info.rejected,
  response: info.response
});
  return true;
}

module.exports = { sendMail };
