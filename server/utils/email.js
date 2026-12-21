/**
 * Minimal email sender.
 *
 * If SMTP_HOST/SMTP_USER/SMTP_PASS are set in .env, real emails are sent via
 * nodemailer. If they're not set (e.g. fresh dev environment), messages are
 * logged to the server console instead so password reset still works without
 * any email provider configured — just copy the link out of the terminal.
 *
 * Requires `nodemailer` to be installed (`npm install nodemailer` in /server)
 * before real emails can be sent. The console fallback has no dependency.
 */

const config = require('../config/env');
const SMTP_CONFIGURED = config.smtp.configured;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let transporter = null;
if (SMTP_CONFIGURED) {
  try {
    // Lazy require so the app still boots if nodemailer isn't installed yet
    // and SMTP just happens to be unset.
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host:   config.smtp.host,
      port:   config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
  } catch (err) {
    console.warn('⚠️  nodemailer is not installed — run `npm install nodemailer` in /server to send real emails.');
    console.warn('    Falling back to console-logged emails for now.');
  }
}

/**
 * @param {string} to
 * @param {string} subject
 * @param {string} html
 * @param {string} text — plain-text fallback
 */
async function sendEmail({ to, subject, html, text }) {
  if (transporter) {
    await transporter.sendMail({
      from: config.smtp.from,
      to,
      subject,
      html,
      text,
    });
    return;
  }

  // Dev fallback — no SMTP configured, just print it.
  console.log('\n──────────────────────────────────────────────');
  console.log('✉️   [DEV EMAIL — SMTP not configured, printing instead]');
  console.log('To:      ', to);
  console.log('Subject: ', subject);
  console.log(text || html);
  console.log('──────────────────────────────────────────────\n');
}

function passwordResetEmail({ username, resetUrl }) {
  const text =
    `Hi ${username},\n\n` +
    `Someone requested a password reset for your RawInk account. ` +
    `If this was you, set a new password here (link expires in 30 minutes):\n\n` +
    `${resetUrl}\n\n` +
    `If you didn't request this, you can safely ignore this email — your password will not change.`;

  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#1e1f22;">
      <h2 style="color:#e63946;">RawInk password reset</h2>
      <p>Hi ${esc(username)},</p>
      <p>Someone requested a password reset for your RawInk account. If this was you, set a new password below. This link expires in <strong>30 minutes</strong>.</p>
      <p style="margin:24px 0;">
        <a href="${resetUrl}" style="background:#e63946;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Reset your password</a>
      </p>
      <p style="color:#80848e;font-size:13px;">If you didn't request this, you can safely ignore this email — your password will not change.</p>
    </div>`;

  return { subject: 'Reset your RawInk password', text, html };
}

function verificationEmail({ username, verifyUrl }) {
  const text = `Hi ${username},\n\nWelcome to RawInk! Confirm your email address to activate your account (link expires in 24 hours):\n\n${verifyUrl}\n\nIf you didn't sign up, you can ignore this email.`;
  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#1e1f22;">
      <h2 style="color:#e63946;">Welcome to RawInk</h2>
      <p>Hi ${esc(username)},</p>
      <p>Confirm your email address to finish setting up your account. This link expires in <strong>24 hours</strong>.</p>
      <p style="margin:24px 0;"><a href="${verifyUrl}" style="background:#e63946;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Verify my email</a></p>
      <p style="color:#80848e;font-size:13px;">If you didn't sign up, you can ignore this email.</p>
    </div>`;
  return { subject: 'Verify your RawInk email', text, html };
}

module.exports = { sendEmail, passwordResetEmail, verificationEmail, SMTP_CONFIGURED };
