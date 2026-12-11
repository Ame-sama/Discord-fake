import nodemailer from "nodemailer";

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() ||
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

  // 1. Brevo HTTP API (Port 443 — never blocked by Render Free Tier, sends to ANY email, 300/day free)
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const senderEmail =
      process.env.SMTP_USER?.trim() ||
      process.env.BREVO_SENDER_EMAIL?.trim() ||
      "no-reply@tubgether.app";
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "accept": "application/json",
          "content-type": "application/json",
          "api-key": brevoKey,
        },
        body: JSON.stringify({
          sender: { name: "Tubgether", email: senderEmail },
          to: [{ email: toEmail, name: displayName }],
          subject,
          htmlContent: html,
        }),
      });
      if (res.ok) {
        console.log(`[Mailer] Đã gửi OTP qua Brevo tới ${toEmail}`);
        return { sentViaSmtp: true };
      }
      const errBody = await res.text();
      console.error("[Mailer] Brevo lỗi:", res.status, errBody);
      return { sentViaSmtp: false, smtpError: `Brevo (${res.status}): ${errBody}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối Brevo";
      console.error("[Mailer] Brevo exception:", msg);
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
