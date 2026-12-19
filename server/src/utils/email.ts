import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env.js";

function createRawEmail(params: {
  to: string;
  from: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): string {
  const boundary = `__boundary_${Date.now()}__`;
  const subjectEncoded = `=?utf-8?B?${Buffer.from(params.subject).toString("base64")}?=`;

  const lines = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Subject: ${subjectEncoded}`,
    params.replyTo ? `Reply-To: ${params.replyTo}` : null,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: 7bit`,
    ``,
    params.text,
    ``,
    params.html ? `--${boundary}` : null,
    params.html ? `Content-Type: text/html; charset="UTF-8"` : null,
    params.html ? `Content-Transfer-Encoding: 7bit` : null,
    params.html ? `` : null,
    params.html ? params.html : null,
    params.html ? `` : null,
    `--${boundary}--`,
  ].filter((line): line is string => line !== null);

  const rawMessage = lines.join("\r\n");
  return Buffer.from(rawMessage)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function createTransporter(options?: { forcePort?: number; forceSecure?: boolean }): nodemailer.Transporter | null {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const rawPass = env.SMTP_PASS?.trim();
  const pass = rawPass?.replace(/\s+/g, "");

  if (!host || !user || !pass) {
    return null;
  }

  const isGmail = host.toLowerCase().includes("gmail") || user.toLowerCase().endsWith("@gmail.com");

  // Determine port and secure flag. Explicit overrides (used by fallback)
  // always take precedence so port 465 <-> 587 retry works for Gmail too.
  let port = options?.forcePort ?? (env.SMTP_PORT ? Number(env.SMTP_PORT) : undefined);
  let secure = options?.forceSecure;

  if (!options?.forcePort) {
    if (isGmail) {
      // On cloud hosting port 465 SSL is typically more reliable than 587.
      if (!port || port === 587) {
        port = 465;
      }
    } else if (!port) {
      port = 587;
    }
  }

  if (secure === undefined) {
    secure = port === 465;
  }

  return nodemailer.createTransport({
    host: isGmail ? "smtp.gmail.com" : host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10000, // 10s connection timeout to prevent hanging HTTP responses
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

let lastEmailDeliveryError: string | null = null;

export function getEmailStatusSnapshot(): {
  configured: boolean;
  providers: string[];
  lastError: string | null;
} {
  const providers: string[] = [];
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN) {
    providers.push("gmail_api");
  }
  if (env.RESEND_API_KEY) providers.push("resend");
  if (env.BREVO_API_KEY) providers.push("brevo");
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) providers.push("smtp");
  return {
    configured: providers.length > 0,
    providers,
    lastError: lastEmailDeliveryError,
  };
}

export function isEmailConfigured(): boolean {
  return Boolean(
    (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN) ||
    env.RESEND_API_KEY ||
    env.BREVO_API_KEY ||
    (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS)
  );
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<{ delivered: boolean; configured: boolean; error?: string; providerMessageId?: string }> {
  if (!isEmailConfigured()) {
    return { delivered: false, configured: false };
  }

  let lastError: string | undefined;

  // Priority 1: Google Gmail REST API (Port 443 HTTPS - Works 100% on Render Free Tier)
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN) {
    try {
      const oauth2Client = new OAuth2Client(
        env.GOOGLE_CLIENT_ID,
        env.GOOGLE_CLIENT_SECRET,
        "https://developers.google.com/oauthplayground"
      );

      oauth2Client.setCredentials({
        refresh_token: env.GMAIL_REFRESH_TOKEN,
      });

      const tokenResponse = await oauth2Client.getAccessToken();
      const accessToken = tokenResponse.token;

      if (!accessToken) {
        throw new Error("Failed to retrieve access token from Google OAuth2 client");
      }

      const senderEmail = env.GMAIL_USER || env.SMTP_USER || "renuscollection05@gmail.com";
      const from = `Renu's Collections <${senderEmail}>`;
      const raw = createRawEmail({
        from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        replyTo: params.replyTo,
      });

      const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await res.json()) as any;
      if (res.ok && data?.id) {
        lastEmailDeliveryError = null;
        console.log("[Email] Delivered successfully via Google Gmail API:", data.id);
        return { delivered: true, configured: true, providerMessageId: data.id };
      } else {
        const errMsg = data?.error?.message || JSON.stringify(data);
        console.error("[Email] Gmail API send error:", errMsg);
        lastError = `Gmail API: ${errMsg}`;
      }
    } catch (err: any) {
      console.error("[Email] Gmail API dispatch failed:", err?.message || err);
      lastError = err?.message || "Gmail API error";
    }
  }

  // Priority 2: Resend HTTP API (Port 443 HTTPS - Works 100% on Render Free Tier)
  if (env.RESEND_API_KEY) {
    try {
      const from =
        env.EMAIL_FROM && !env.EMAIL_FROM.includes("reyanluxe.com")
          ? env.EMAIL_FROM
          : "Renu's Collections <onboarding@resend.dev>";

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html ?? params.text,
          reply_to: params.replyTo,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await res.json()) as any;
      if (res.ok && data?.id) {
        lastEmailDeliveryError = null;
        console.log("[Email] Delivered successfully via Resend HTTP API:", data.id);
        return { delivered: true, configured: true, providerMessageId: data.id };
      } else {
        const errMsg = data?.message || JSON.stringify(data);
        console.error("[Email] Resend API error:", errMsg);
        lastError = `Resend error: ${errMsg}`;
      }
    } catch (err: any) {
      console.error("[Email] Resend fetch failed:", err?.message || err);
      lastError = err?.message || "Resend network error";
    }
  }

  // Priority 3: Brevo HTTP API (Port 443 HTTPS - Works 100% on Render Free Tier)
  if (env.BREVO_API_KEY) {
    try {
      const fromEmail =
        env.EMAIL_FROM && !env.EMAIL_FROM.includes("reyanluxe.com")
          ? env.EMAIL_FROM
          : (env.GMAIL_USER || env.SMTP_USER || "renuscollection05@gmail.com");

      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.BREVO_API_KEY.trim(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "Renu's Collections", email: fromEmail },
          to: [{ email: params.to }],
          subject: params.subject,
          textContent: params.text,
          htmlContent: params.html ?? params.text,
          replyTo: params.replyTo ? { email: params.replyTo } : undefined,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await res.json()) as any;
      if (res.ok && (data?.messageId || data?.messageIds)) {
        lastEmailDeliveryError = null;
        console.log("[Email] Delivered successfully via Brevo HTTP API:", data.messageId);
        return { delivered: true, configured: true, providerMessageId: data.messageId || data.messageIds?.[0] };
      } else {
        const errMsg = data?.message || JSON.stringify(data);
        console.error("[Email] Brevo API error:", errMsg);
        lastError = `Brevo error: ${errMsg}`;
      }
    } catch (err: any) {
      console.error("[Email] Brevo fetch failed:", err?.message || err);
      lastError = err?.message || "Brevo network error";
    }
  }

  // Priority 4: Direct SMTP (Only works on hosts without blocked outbound SMTP ports)
  const user = env.SMTP_USER?.trim();
  const from =
    env.EMAIL_FROM && !env.EMAIL_FROM.includes("reyanluxe.com")
      ? env.EMAIL_FROM
      : user
      ? `Renu's Collections <${user}>`
      : "renuscollection05@gmail.com";

  let mailer = createTransporter();
  if (!mailer) {
    lastEmailDeliveryError = lastError ?? "No mail transport available";
    return { delivered: false, configured: true, error: lastEmailDeliveryError };
  }

  try {
    await mailer.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html ?? params.text,
      replyTo: params.replyTo,
    });
    lastEmailDeliveryError = null;
    return { delivered: true, configured: true };
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    console.error("[Email] Primary send attempt failed:", errorMsg);

    // If primary attempt timed out / refused connection, try alternate port (465 <-> 587)
    if (errorMsg.includes("timeout") || errorMsg.includes("ECONNREFUSED") || errorMsg.includes("ETIMEDOUT")) {
      const primaryUsed587 = env.SMTP_PORT === 587 && !(env.SMTP_HOST?.toLowerCase().includes("gmail") || user?.toLowerCase().endsWith("@gmail.com"));
      const fallbackPort = primaryUsed587 ? 465 : 587;
      const fallbackSecure = fallbackPort === 465;
      console.log(`[Email] Retrying via port ${fallbackPort} fallback...`);
      try {
        const fallbackMailer = createTransporter({ forcePort: fallbackPort, forceSecure: fallbackSecure });
        if (fallbackMailer) {
          await fallbackMailer.sendMail({
            from,
            to: params.to,
            subject: params.subject,
            text: params.text,
            html: params.html ?? params.text,
            replyTo: params.replyTo,
          });
          lastEmailDeliveryError = null;
          console.log(`[Email] Fallback via port ${fallbackPort} succeeded!`);
          return { delivered: true, configured: true };
        }
      } catch (fallbackErr: any) {
        console.error("[Email] Fallback send attempt also failed:", fallbackErr?.message || fallbackErr);
      }
    }

    const combinedError = lastError ? `${lastError} | SMTP: ${errorMsg}` : errorMsg || "SMTP delivery failed";
    lastEmailDeliveryError = combinedError;
    return { delivered: false, configured: true, error: combinedError };
  }
}

export async function sendPasswordResetEmail(
  email: string,
  resetUrl: string
): Promise<{ delivered: boolean; configured: boolean; error?: string }> {
  return sendEmail({
    to: email,
    subject: "Reset your Renu's Collections password",
    text: `You requested a password reset for your Renu's Collections account.\n\nReset your password using this link (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#FBF7F4;border-radius:12px;color:#3E2F2A;">
        <h2 style="margin:0 0 12px;font-size:20px;color:#3E2F2A;">Reset Your Password</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#5C4D47;">
          You requested a password reset for your Renu's Collections account. Click the button below to choose a new password:
        </p>
        <p style="margin:24px 0;">
          <a href="${resetUrl}" style="display:inline-block;padding:12px 24px;background:#B66F72;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:bold;font-size:14px;">
            Reset Password
          </a>
        </p>
        <p style="margin:0 0 12px;font-size:12px;color:#756861;word-break:break-all;">
          Or copy and paste this link into your browser:<br />${resetUrl}
        </p>
        <p style="margin:0;font-size:12px;color:#756861;">
          This link expires in 1 hour. If you did not request this, you can safely ignore this email.
        </p>
      </div>
    `,
  });
}
