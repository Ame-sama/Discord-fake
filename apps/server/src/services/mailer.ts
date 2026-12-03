import nodemailer from "nodemailer";

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

export async function sendVerificationEmail(
  toEmail: string,
  displayName: string,
  code: string
): Promise<{ sentViaSmtp: boolean; smtpError?: string }> {
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim()?.replace(/\s+/g, "");
  const from = process.env.SMTP_FROM?.trim() || `CineSync Watch Party <${user}>`;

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
      subject: `[CineSync] Mã xác nhận tài khoản của bạn: ${code}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #1E1F22; color: #DBDEE1; padding: 24px; border-radius: 12px;">
          <h2 style="color: #F2F3F5; margin-top: 0;">Chào mừng ${displayName} đến với CineSync!</h2>
          <p style="color: #B5BAC1; font-size: 14px; line-height: 1.5;">
            Cảm ơn bạn đã đăng ký tài khoản. Vui lòng nhập mã xác nhận 6 chữ số dưới đây để hoàn tất kích hoạt:
          </p>
          <div style="background: #313338; border: 1px solid #5865F2; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #5865F2;">${code}</span>
          </div>
          <p style="color: #949BA4; font-size: 12px;">
            Mã có hiệu lực trong vòng 10 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.
          </p>
        </div>
      `,
    });

    return { sentViaSmtp: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Mailer] Lỗi gửi email SMTP:", msg);
    return { sentViaSmtp: false, smtpError: msg };
  }
}
