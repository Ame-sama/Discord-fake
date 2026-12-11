import nodemailer from "nodemailer";

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.MAIL_WEBHOOK_URL?.trim() ||
      process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim())
  );
}

function buildOtpHtml(displayName: string, code: string): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #18181B; color: #FAFAFA; padding: 24px; border-radius: 12px; border: 1px solid #27272A;">
      <h2 style="color: #FAFAFA; margin-top: 0;">Chào mừng ${displayName} đến với Tubgether!</h2>
      <p style="color: #A1A1AA; font-size: 14px; line-height: 1.5;">
        Cảm ơn bạn đã đăng ký tài khoản. Vui lòng nhập mã xác nhận 6 chữ số dưới đây để hoàn tất kích hoạt:
      </p>
      <div style="margin: 20px 0; padding: 16px; background: #09090B; border-radius: 10px; text-align: center; letter-spacing: 6px; font-size: 28px; font-weight: bold; color: #F43F5E;">
        ${code}
      </div>
      <p style="color: #71717A; font-size: 12px; margin-bottom: 0;">
        Mã có hiệu lực trong 15 phút. Nếu bạn không thực hiện đăng ký này, hãy bỏ qua email.
      </p>
    </div>
  `;
}

export async function sendVerificationEmail(
  toEmail: string,
  displayName: string,
  code: string
): Promise<{ sentViaSmtp: boolean; smtpError?: string }> {
  const subject = `[Tubgether] Mã xác nhận tài khoản của bạn: ${code}`;
  const html = buildOtpHtml(displayName, code);

  // 1. Google Apps Script HTTPS Webhook (Port 443 — sends via Gmail to ANY email, no phone/domain needed)
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: toEmail, subject, html }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (data.ok !== false) {
          console.log(`[Mailer] Đã gửi OTP qua Google Apps Script tới ${toEmail}`);
          return { sentViaSmtp: true };
        }
        return { sentViaSmtp: false, smtpError: data.error || "Apps Script trả lỗi" };
      }
      const errBody = await res.text();
      return { sentViaSmtp: false, smtpError: `Webhook (${res.status}): ${errBody}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối Mail Webhook";
      return { sentViaSmtp: false, smtpError: msg };
    }
  }

  // 2. Resend HTTP API (Port 443)
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.SMTP_FROM?.trim() || "Tubgether <onboarding@resend.dev>",
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) {
        console.log(`[Mailer] Đã gửi OTP qua Resend tới ${toEmail}`);
        return { sentViaSmtp: true };
      }
      const errBody = await res.text();
      return { sentViaSmtp: false, smtpError: `Resend (${res.status}): ${errBody}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối Resend";
      return { sentViaSmtp: false, smtpError: msg };
    }
  }

  // 3. Fallback: Classic SMTP (works locally; Render Free Tier blocks ports 465/587)
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim()?.replace(/\s+/g, "");
  const from = process.env.SMTP_FROM?.trim() || `Tubgether <${user}>`;

  if (!user || !pass) {
    console.log(
      `[Mailer][DEV FALLBACK] Mã xác nhận cho ${toEmail} (${displayName}): ${code}`
    );
    return { sentViaSmtp: false };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transporter.sendMail({
      from,
      to: toEmail,
      subject,
      html,
    });

    console.log(`[Mailer] Đã gửi OTP tới ${toEmail}`);
    return { sentViaSmtp: true };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Không thể gửi email qua SMTP.";
    console.error("[Mailer] Lỗi gửi email:", message);
    return { sentViaSmtp: false, smtpError: message };
  }
}
