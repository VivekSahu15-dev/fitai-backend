import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from './logger';

const smtp =
  env.MAIL_TRANSPORT === 'smtp'
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465, // 587 upgrades with STARTTLS automatically
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      })
    : null;

// "FitAI <me@gmail.com>"  ->  { name: "FitAI", email: "me@gmail.com" }
function parseSender(from: string): { name?: string; email: string } {
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return match ? { name: match[1].trim() || undefined, email: match[2].trim() } : { email: from.trim() };
}

export async function sendOtpEmail(to: string, code: string, purpose: 'login' | 'reset', ttlMinutes: number) {
  const subject = purpose === 'login' ? 'Your FitAI login code' : 'Reset your FitAI password';
  const intro = purpose === 'login' ? 'Use this code to finish logging in:' : 'Use this code to reset your password:';
  const text = `${intro} ${code}\n\nThis code expires in ${ttlMinutes} minutes. If you didn't request it, you can ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px">
    <h2>FitAI</h2><p>${intro}</p>
    <p style="font-size:34px;letter-spacing:8px;font-weight:bold">${code}</p>
    <p style="color:#666">This code expires in ${ttlMinutes} minutes. If you didn't request it, you can ignore this email.</p></div>`;

  if (env.MAIL_TRANSPORT === 'console') {
    logger.info(`[DEV] ${purpose} OTP for ${to}: ${code}`);
    return;
  }

  if (env.MAIL_TRANSPORT === 'brevo') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: parseSender(env.MAIL_FROM),
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Brevo API error ${res.status}: ${await res.text()}`);
    return;
  }

  await smtp!.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
}