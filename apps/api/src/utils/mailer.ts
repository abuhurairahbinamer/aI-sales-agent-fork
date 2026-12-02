import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { env } from "../config/env";

function getSmtpCredentials() {
  // Local development reads a .env file. On a deployed server the platform's own environment variables are used
  // and must never be replaced by a leftover file, so nothing is overridden here.
  const envFile = path.resolve(__dirname, "../../../../.env");
  if (fs.existsSync(envFile)) dotenv.config({ path: envFile });

  const smtpUser = (process.env.SMTP_USER || env.SMTP_USER)?.trim();
  const smtpPass = (process.env.SMTP_PASS || env.SMTP_PASS)?.replace(/\s+/g, "");
  return { smtpUser, smtpPass };
}

type MailMessage = { to: string; subject: string; text: string; html?: string };

export interface BrevoSendOptions extends MailMessage {
  senderEmail?: string;
  senderName?: string;
  replyTo?: { email: string; name?: string };
  headers?: Record<string, string>;
}

function parseSender(raw: string | undefined, fallbackEmail?: string): { name: string; email: string } | null {
  const value = raw?.trim();
  if (value) {
    const match = value.match(/^(?:"?([^"]*)"?\s*)?<([^>\s]+@[^>\s]+)>$/);
    if (match) {
      return { name: match[1]?.trim() || "AI Sales Agent", email: match[2].trim() };
    }
    if (value.includes("@")) {
      return { name: "AI Sales Agent", email: value };
    }
  }
  return fallbackEmail ? { name: "AI Sales Agent", email: fallbackEmail } : null;
}

export function hasBrevoConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY?.trim());
}

/** Sends one email through Brevo's HTTPS v3 API (works on hosts that block outbound SMTP ports). */
export async function sendViaBrevo(opts: BrevoSendOptions): Promise<void> {
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (!brevoKey) {
    throw new Error("BREVO_API_KEY is not configured.");
  }
  const { smtpUser } = getSmtpCredentials();
  // Ignore Resend's sandbox sender if it was left in MAIL_FROM when switching to Brevo.
  const mailFrom = process.env.MAIL_FROM?.trim();
  const usableMailFrom = mailFrom && !/@resend\.dev\b/i.test(mailFrom) ? mailFrom : undefined;
  const sender = parseSender(process.env.BREVO_SENDER_EMAIL?.trim() || usableMailFrom, smtpUser || opts.senderEmail);
  if (!sender) {
    throw new Error("Brevo requires a sender email. Set MAIL_FROM or SMTP_USER to the email verified in your Brevo account.");
  }
  if (opts.senderName?.trim() && !usableMailFrom && !process.env.BREVO_SENDER_EMAIL?.trim()) {
    sender.name = opts.senderName.trim();
  }

  const payload: Record<string, unknown> = {
    sender,
    to: [{ email: opts.to }],
    subject: opts.subject,
    textContent: opts.text,
  };
  if (opts.html) payload.htmlContent = opts.html;
  if (opts.replyTo?.email) {
    payload.replyTo = opts.replyTo.name?.trim()
      ? { email: opts.replyTo.email, name: opts.replyTo.name.trim() }
      : { email: opts.replyTo.email };
  }
  if (opts.headers && Object.keys(opts.headers).length > 0) {
    payload.headers = opts.headers;
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { accept: "application/json", "api-key": brevoKey, "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`Brevo rejected the email (HTTP ${res.status}) ${detail}`.trim());
  }
}

/**
 * Sends one email. Order of preference:
 *  1. BREVO_API_KEY set   -> Brevo over HTTPS (300/day free, sends to any email from a verified Gmail; works on hosts that block SMTP ports).
 *  2. RESEND_API_KEY set  -> Resend over HTTPS (works on hosts that block SMTP ports, e.g. Render, Railway, Fly free tiers).
 *  3. SMTP_USER + SMTP_PASS -> SMTP. SMTP_HOST / SMTP_PORT / SMTP_SECURE are optional (default: Gmail on 465).
 * Every attempt has a time limit, so a blocked port fails with a clear message instead of hanging the request.
 * Returns false when no mail provider is configured; throws when sending fails.
 */
async function deliver(msg: MailMessage): Promise<boolean> {
  if (hasBrevoConfigured()) {
    await sendViaBrevo(msg);
    return true;
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const { smtpUser, smtpPass } = getSmtpCredentials();

  if (resendKey) {
    const from = process.env.MAIL_FROM?.trim() || (smtpUser ? `AI Sales Agent <${smtpUser}>` : "AI Sales Agent <onboarding@resend.dev>");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new Error(`Resend rejected the email (HTTP ${res.status}) ${detail}`.trim());
    }
    return true;
  }

  if (!smtpUser || !smtpPass) return false;

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user: smtpUser, pass: smtpPass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM?.trim() || `"AI Sales Agent" <${smtpUser}>`,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET" || code === "ECONNREFUSED") {
      throw new Error(`Could not reach the mail server ${host}:${port}. Many hosting providers block SMTP; set BREVO_API_KEY or RESEND_API_KEY (HTTPS email) instead.`);
    }
    if (code === "EAUTH") {
      throw new Error("The mail server rejected SMTP_USER / SMTP_PASS. For Gmail use an App Password.");
    }
    throw err;
  }
  return true;
}

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function sendOtpEmail(toEmail: string, otp: string): Promise<boolean> {
  const sent = await deliver({
    to: toEmail,
    subject: `${otp} is your AI Sales Agent password reset code`,
    text: `Your password reset OTP code is: ${otp}\n\nThis code will expire in 10 minutes. If you did not request a password reset, please ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #0b0f19; color: #f8fafc;">
        <h2 style="margin-top: 0; color: #818cf8;">AI Sales Agent</h2>
        <p style="font-size: 15px; color: #cbd5e1;">Use the 6-digit verification code below to reset your password:</p>
        <div style="margin: 24px 0; padding: 16px; text-align: center; background-color: #111623; border: 1px solid #2a3350; border-radius: 8px;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #f8fafc;">${otp}</span>
        </div>
        <p style="font-size: 13px; color: #94a3b8;">This code expires in <strong>10 minutes</strong>. Do not share this code with anyone.</p>
      </div>
    `,
  });

  if (!sent) {
    console.warn(`\n[MAILER WARNING] No mail provider configured (BREVO_API_KEY, RESEND_API_KEY, or SMTP_USER/SMTP_PASS). Skipping real email delivery. OTP for ${toEmail}: ${otp}\n`);
    return false;
  }
  console.log(`\n[MAILER] Successfully sent 6-digit OTP email to ${toEmail}\n`);
  return true;
}

export interface TeamInviteEmailParams {
  toEmail: string;
  inviterName: string;
  organizationName: string;
  role: string;
  token: string;
}

export async function sendTeamInviteEmail(params: TeamInviteEmailParams): Promise<boolean> {
  const webUrl = (process.env.WEB_URL || env.WEB_URL || "http://localhost:3000").replace(/\/$/, "");
  if (/localhost|127\.0\.0\.1/.test(webUrl) && process.env.NODE_ENV === "production") {
    console.warn(`[MAILER WARNING] WEB_URL is "${webUrl}" on a production server, so invitation links will point to localhost. Set WEB_URL to your deployed site address.`);
  }
  // The /accept-invite page reads the token, asks a new person for a name + password (or an existing account for its password)
  // and signs them straight into the workspace.
  const inviteLink = `${webUrl}/accept-invite?token=${encodeURIComponent(params.token)}`;
  const inviterName = escapeHtml(params.inviterName);
  const organizationName = escapeHtml(params.organizationName);
  const role = escapeHtml(params.role);

  const sent = await deliver({
    to: params.toEmail,
    subject: `${params.inviterName} invited you to join ${params.organizationName} on AI Sales Agent`,
    text: `${params.inviterName} has invited you to join ${params.organizationName} as a ${params.role} on AI Sales Agent.\n\nAccept your invitation here:\n${inviteLink}\n\nThis invitation expires in 7 days.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #2a3350; border-radius: 14px; background-color: #0b0f19; color: #f8fafc;">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 20px;">
          <h2 style="margin: 0; color: #818cf8; font-size: 22px;">AI Sales Agent</h2>
        </div>
        <p style="font-size: 16px; line-height: 1.5; color: #e2e8f0; margin-bottom: 8px;">
          <strong>${inviterName}</strong> has invited you to join <strong>${organizationName}</strong> as a <strong>${role}</strong>.
        </p>
        <p style="font-size: 14px; color: #94a3b8; line-height: 1.5; margin-bottom: 24px;">
          Collaborate on AI-powered prospecting, multichannel sequences, and approval pipelines in real-time.
        </p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${inviteLink}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 600; padding: 12px 28px; border-radius: 8px; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.4);">
            Accept Invitation &amp; Join Workspace
          </a>
        </div>
        <p style="font-size: 12px; color: #64748b; line-height: 1.4; margin-top: 24px; border-top: 1px solid #1e293b; padding-top: 16px;">
          Or copy and paste this link into your browser:<br/>
          <a href="${inviteLink}" style="color: #818cf8; word-break: break-all;">${inviteLink}</a>
        </p>
        <p style="font-size: 12px; color: #64748b; margin-top: 12px;">
          This invitation will expire in <strong>7 days</strong>. If you were not expecting this invitation, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  if (!sent) {
    console.warn(`\n[MAILER WARNING] No mail provider configured. Cannot send team invite email to ${params.toEmail}. Token: ${params.token}\n`);
    return false;
  }
  console.log(`\n[MAILER] Successfully sent Team Invitation email to ${params.toEmail}\n`);
  return true;
}

export interface NoticeEmailParams {
  toEmail: string;
  subject: string;
  /** Plain sentences, one per paragraph. */
  lines: string[];
}

/**
 * A short account notice for people who cannot see in-app notifications because they are signed out or locked out
 * (removed from a team, workspace deleted, ownership changed). Never throws.
 */
export async function sendNoticeEmail(params: NoticeEmailParams): Promise<boolean> {
  try {
    const paragraphs = params.lines
      .map((l) => `<p style="font-size: 15px; line-height: 1.55; color: #e2e8f0; margin: 0 0 12px;">${escapeHtml(l)}</p>`)
      .join("");
    const sent = await deliver({
      to: params.toEmail,
      subject: params.subject,
      text: params.lines.join("\n\n"),
      html: `<div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #2a3350; border-radius: 14px; background-color: #0b0f19;"><h2 style="margin: 0 0 18px; color: #818cf8; font-size: 20px;">AI Sales Agent</h2>${paragraphs}</div>`,
    });
    if (!sent) {
      console.warn(`\n[MAILER WARNING] Mail not configured. Notice not emailed to ${params.toEmail}: ${params.subject}\n`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[MAILER ERROR] Could not send account notice:", err);
    return false;
  }
}
