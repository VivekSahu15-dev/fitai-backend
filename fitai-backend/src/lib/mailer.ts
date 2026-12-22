import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from './logger';

const transporter =
  env.MAIL_TRANSPORT === 'smtp'
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      })
    : null;

export async function sendOtpEmail(to: string, code: string, purpose: 'signup' | 'login', ttlMinutes: number) {
  const subject = purpose === 'signup' ? 'Verify your FitAI account' : 'Your FitAI login code';
  const intro = purpose === 'signup' ? 'Use this code to verify your email address:' : 'Use this code to finish logging in:';

  if (!transporter) {
    logger.info(`[DEV] ${purpose} OTP for ${to}: ${code}`);
    return;
  }

  await transporter.sendMail({
    from: env.MAIL_FROM,
    to,
    subject,
    text: `${intro} ${code}\n\nThis code expires in ${ttlMinutes} minutes. If you didn't request it, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px">
      <h2>FitAI</h2><p>${intro}</p>
      <p style="font-size:34px;letter-spacing:8px;font-weight:bold">${code}</p>
      <p style="color:#666">This code expires in ${ttlMinutes} minutes. If you didn't request it, you can ignore this email.</p></div>`,
  });
}