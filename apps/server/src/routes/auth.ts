import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/User.js";
import { isDbConnected } from "../db.js";
import { sendVerificationEmail } from "../services/mailer.js";

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || "cinesync_dev_secret_key";

interface MemUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  passwordHash: string;
  isVerified: boolean;
  verificationCode?: string;
  verificationExpires?: number;
}

const memoryUsers = new Map<string, MemUser>();

function signToken(payload: {
  id: string;
  username: string;
  email: string;
  displayName: string;
}) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

function generateOtpCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;

router.post("/register", async (req, res) => {
  try {
    const username = String(req.body.username || "")
      .trim()
      .toLowerCase();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const displayName = String(req.body.displayName || "").trim();
    const password = String(req.body.password || "");
    const confirmPassword = String(req.body.confirmPassword || "");

    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({
        error:
          "Tên đăng nhập phải dài 3–30 ký tự, chỉ gồm chữ thường, số, dấu gạch dưới (_) hoặc dấu chấm (.).",
      });
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: "Địa chỉ email không hợp lệ." });
      return;
    }

    if (!displayName || displayName.length > 40) {
      res.status(400).json({
        error: "Tên hiển thị không được để trống (tối đa 40 ký tự).",
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ error: "Mật khẩu phải có ít nhất 6 ký tự." });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({ error: "Mật khẩu xác nhận không khớp." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (isDbConnected()) {
      const existingUsername = await UserModel.findOne({ username });
      if (existingUsername && existingUsername.isVerified) {
        res.status(409).json({ error: "Tên đăng nhập đã được sử dụng." });
        return;
      }

      const existingEmail = await UserModel.findOne({ email });
      if (existingEmail && existingEmail.isVerified) {
        res.status(409).json({ error: "Email này đã được đăng ký." });
        return;
      }

      if (existingEmail && !existingEmail.isVerified) {
        existingEmail.username = username;
        existingEmail.displayName = displayName;
        existingEmail.passwordHash = passwordHash;
        existingEmail.verificationCode = code;
        existingEmail.verificationExpires = expiresAt;
        await existingEmail.save();
      } else if (existingUsername && !existingUsername.isVerified) {
        existingUsername.email = email;
        existingUsername.displayName = displayName;
        existingUsername.passwordHash = passwordHash;
        existingUsername.verificationCode = code;
        existingUsername.verificationExpires = expiresAt;
        await existingUsername.save();
      } else {
        await UserModel.create({
          username,
          email,
          displayName,
          passwordHash,
          isVerified: false,
          verificationCode: code,
          verificationExpires: expiresAt,
        });
      }

      const { sentViaSmtp, smtpError } = await sendVerificationEmail(
        email,
        displayName,
        code
      );

      res.json({
        requiresVerification: true,
        email,
        sentViaSmtp,
        ...(sentViaSmtp ? {} : { devCode: code }),
        message: sentViaSmtp
          ? "Đã gửi mã xác nhận 6 chữ số tới email của bạn."
          : smtpError
          ? `Không gửi được email (${smtpError}). Dùng mã dự phòng bên dưới để xác nhận.`
          : "Chế độ dev (chưa cấu hình SMTP): dùng mã bên dưới để xác nhận.",
      });
      return;
    }

    // In-memory fallback
    for (const u of memoryUsers.values()) {
      if (u.username === username && u.isVerified) {
        res.status(409).json({ error: "Tên đăng nhập đã được sử dụng." });
        return;
      }
      if (u.email === email && u.isVerified) {
        res.status(409).json({ error: "Email này đã được đăng ký." });
        return;
      }
    }

    const id = `mem-${Date.now()}`;
    memoryUsers.set(email, {
      id,
      username,
      email,
      displayName,
      passwordHash,
      isVerified: false,
      verificationCode: code,
      verificationExpires: expiresAt.getTime(),
    });

    const { sentViaSmtp } = await sendVerificationEmail(
      email,
      displayName,
      code
    );
    res.json({
      requiresVerification: true,
      email,
      sentViaSmtp,
      ...(sentViaSmtp ? {} : { devCode: code }),
      message: sentViaSmtp
        ? "Đã gửi mã xác nhận 6 chữ số tới email của bạn."
        : "Chế độ dev (chưa cấu hình SMTP): dùng mã bên dưới để xác nhận.",
    });
  } catch (err: unknown) {
    console.error("[Auth] Register error:", err);
    const e = err as { code?: number; message?: string };
    if (e?.code === 11000) {
      res.status(409).json({
        error: "Tên đăng nhập hoặc email đã tồn tại trong hệ thống.",
      });
      return;
    }
    res.status(500).json({
      error: `Lỗi server khi đăng ký: ${e?.message || "Unknown error"}`,
    });
  }
});

router.post("/verify-email", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const code = String(req.body.code || "").trim();

    if (!email || !code) {
      res.status(400).json({ error: "Vui lòng nhập email và mã xác nhận." });
      return;
    }

    if (isDbConnected()) {
      const user = await UserModel.findOne({ email });
      if (!user) {
        res.status(404).json({ error: "Không tìm thấy tài khoản." });
        return;
      }
      if (user.isVerified) {
        const userObj = {
          id: user._id.toString(),
          username: user.username,
          email: user.email,
          displayName: user.displayName,
        };
        res.json({ token: signToken(userObj), user: userObj });
        return;
      }
      if (
        !user.verificationCode ||
        user.verificationCode !== code ||
        !user.verificationExpires ||
        user.verificationExpires.getTime() < Date.now()
      ) {
        res.status(400).json({
          error: "Mã xác nhận không đúng hoặc đã hết hạn.",
        });
        return;
      }

      user.isVerified = true;
      user.verificationCode = undefined;
      user.verificationExpires = undefined;
      await user.save();

      const userObj = {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        displayName: user.displayName,
      };
      res.json({ token: signToken(userObj), user: userObj });
      return;
    }

    const mem = memoryUsers.get(email);
    if (!mem) {
      res.status(404).json({ error: "Không tìm thấy tài khoản." });
      return;
    }
    if (
      mem.verificationCode !== code ||
      !mem.verificationExpires ||
      mem.verificationExpires < Date.now()
    ) {
      res.status(400).json({
        error: "Mã xác nhận không đúng hoặc đã hết hạn.",
      });
      return;
    }
    mem.isVerified = true;
    mem.verificationCode = undefined;
    const userObj = {
      id: mem.id,
      username: mem.username,
      email: mem.email,
      displayName: mem.displayName,
    };
    res.json({ token: signToken(userObj), user: userObj });
  } catch (err) {
    console.error("[Auth] Verify email error:", err);
    res.status(500).json({ error: "Lỗi server khi xác nhận email." });
  }
});

router.post("/resend-code", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    if (!email) {
      res.status(400).json({ error: "Thiếu địa chỉ email." });
      return;
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (isDbConnected()) {
      const user = await UserModel.findOne({ email });
      if (!user) {
        res.status(404).json({ error: "Không tìm thấy tài khoản." });
        return;
      }
      if (user.isVerified) {
        res.status(400).json({ error: "Tài khoản này đã được xác nhận." });
        return;
      }
      user.verificationCode = code;
      user.verificationExpires = expiresAt;
      await user.save();

      const { sentViaSmtp } = await sendVerificationEmail(
        email,
        user.displayName,
        code
      );
      res.json({
        sentViaSmtp,
        ...(sentViaSmtp ? {} : { devCode: code }),
        message: "Đã gửi lại mã xác nhận mới.",
      });
      return;
    }

    const mem = memoryUsers.get(email);
    if (!mem) {
      res.status(404).json({ error: "Không tìm thấy tài khoản." });
      return;
    }
    mem.verificationCode = code;
    mem.verificationExpires = expiresAt.getTime();
    const { sentViaSmtp } = await sendVerificationEmail(
      email,
      mem.displayName,
      code
    );
    res.json({
      sentViaSmtp,
      ...(sentViaSmtp ? {} : { devCode: code }),
      message: "Đã gửi lại mã xác nhận mới.",
    });
  } catch (err) {
    console.error("[Auth] Resend code error:", err);
    res.status(500).json({ error: "Lỗi server khi gửi lại mã." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.username || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    if (!identifier || !password) {
      res.status(400).json({ error: "Vui lòng nhập đầy đủ thông tin." });
      return;
    }

    if (isDbConnected()) {
      const user = await UserModel.findOne({
        $or: [{ username: identifier }, { email: identifier }],
      });
      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        res.status(401).json({ error: "Sai tên đăng nhập/email hoặc mật khẩu." });
        return;
      }
      if (!user.isVerified) {
        res.status(403).json({
          error: "Tài khoản chưa xác nhận email.",
          requiresVerification: true,
          email: user.email,
        });
        return;
      }
      const userObj = {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        displayName: user.displayName,
      };
      res.json({ token: signToken(userObj), user: userObj });
      return;
    }

    let found: MemUser | undefined;
    for (const u of memoryUsers.values()) {
      if (u.username === identifier || u.email === identifier) {
        found = u;
        break;
      }
    }
    if (!found || !(await bcrypt.compare(password, found.passwordHash))) {
      res.status(401).json({ error: "Sai tên đăng nhập/email hoặc mật khẩu." });
      return;
    }
    if (!found.isVerified) {
      res.status(403).json({
        error: "Tài khoản chưa xác nhận email.",
        requiresVerification: true,
        email: found.email,
      });
      return;
    }
    const userObj = {
      id: found.id,
      username: found.username,
      email: found.email,
      displayName: found.displayName,
    };
    res.json({ token: signToken(userObj), user: userObj });
  } catch (err) {
    console.error("[Auth] Login error:", err);
    res.status(500).json({ error: "Lỗi server khi đăng nhập." });
  }
});

router.get("/me", (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Chưa đăng nhập." });
    return;
  }
  try {
    const decoded = jwt.verify(authHeader.slice(7), JWT_SECRET);
    res.json({ user: decoded });
  } catch {
    res.status(401).json({ error: "Token không hợp lệ hoặc đã hết hạn." });
  }
});

export default router;
