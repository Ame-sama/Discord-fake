import nodemailer from "nodemailer";

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.MAIL_WEBHOOK_URL?.trim() ||
      process.env.BREVO_API_KEY?.trim() ||
      (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim())
  );
}

export async function sendVerificationEmail(
  toEmail: string,
  displayName: string,
  code: string
): Promise<{ sentViaSmtp: boolean; smtpError?: string }> {
  const subject = `[Tubgether] Mã xác nhận tài khoản của bạn: ${code}`;
  const html = `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #18181B; color: #FAFAFA; padding: 24px; border-radius: 12px;">
          <h2 style="color: #FAFAFA; margin-top: 0;">Chào mừng ${displayName} đến với Tubgether!</h2>
          <p style="color: #A1A1AA; font-size: 14px; line-height: 1.5;">
            Cảm ơn bạn đã đăng ký tài khoản. Vui lòng nhập mã xác nhận 6 chữ số dưới đây để hoàn tất kích hoạt:
          </p>
          <div style="background: #09090B; border: 1px solid #E11D48; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #FB7185;">${code}</span>
          </div>
          <p style="color: #71717A; font-size: 12px;">
            Mã có hiệu lực trong vòng 10 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.
          </p>
        </div>
      `;

  // 1. Google Apps Script Webhook (HTTPS 443 — bypasses Render Free SMTP block)
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: toEmail, subject, html }),
      });
      if (res.ok) {
        return { sentViaSmtp: true };
      }
      const errText = await res.text().catch(() => String(res.status));
      console.error("[Mailer] Webhook error:", errText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[Mailer] Webhook exception:", msg);
    }
  }

  // 2. Brevo HTTP API (HTTPS 443 — 300 free emails/day)
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    try {
      const senderEmail =
        process.env.SMTP_USER?.trim() || "noreply@tubgether.app";
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
        return { sentViaSmtp: true };
      }
      const errText = await res.text().catch(() => String(res.status));
      console.error("[Mailer] Brevo API error:", errText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[Mailer] Brevo exception:", msg);
    }
  }

  // 3. Fallback to SMTP (works on Local / Paid Render; Render Free blocks ports 25/465/587)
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

    return { sentViaSmtp: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Mailer] Lỗi gửi email SMTP:", msg);
    return { sentViaSmtp: false, smtpError: msg };
  }
}
