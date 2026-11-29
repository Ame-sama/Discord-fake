import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/User.js";
import { isDbConnected } from "../db.js";

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || "cinesync_dev_secret_key";

// In-memory fallback users when MongoDB is not configured
const memoryUsers = new Map<
  string,
  { id: string; username: string; displayName: string; passwordHash: string }
>();

function signToken(payload: { id: string; username: string; displayName: string }) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

router.post("/register", async (req, res) => {
  try {
    const username = String(req.body.username || "")
      .trim()
      .toLowerCase();
    const displayName = String(req.body.displayName || "").trim();
    const password = String(req.body.password || "");

    if (username.length < 3 || password.length < 4 || !displayName) {
      res.status(400).json({
        error:
          "Username (>=3 ký tự), tên hiển thị và mật khẩu (>=4 ký tự) là bắt buộc.",
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    if (isDbConnected()) {
      const existing = await UserModel.findOne({ username });
      if (existing) {
        res.status(409).json({ error: "Tên đăng nhập đã tồn tại." });
        return;
      }
      const user = await UserModel.create({
        username,
        displayName,
        passwordHash,
      });
      const userObj = {
        id: user._id.toString(),
        username: user.username,
        displayName: user.displayName,
      };
      res.json({ token: signToken(userObj), user: userObj });
      return;
    }

    if (memoryUsers.has(username)) {
      res.status(409).json({ error: "Tên đăng nhập đã tồn tại." });
      return;
    }
    const id = `mem-${Date.now()}`;
    memoryUsers.set(username, { id, username, displayName, passwordHash });
    const userObj = { id, username, displayName };
    res.json({ token: signToken(userObj), user: userObj });
  } catch (err) {
    console.error("[Auth] Register error:", err);
    res.status(500).json({ error: "Lỗi server khi đăng ký." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const username = String(req.body.username || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    if (!username || !password) {
      res.status(400).json({ error: "Vui lòng nhập đầy đủ thông tin." });
      return;
    }

    if (isDbConnected()) {
      const user = await UserModel.findOne({ username });
      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        res.status(401).json({ error: "Sai tên đăng nhập hoặc mật khẩu." });
        return;
      }
      const userObj = {
        id: user._id.toString(),
        username: user.username,
        displayName: user.displayName,
      };
      res.json({ token: signToken(userObj), user: userObj });
      return;
    }

    const memUser = memoryUsers.get(username);
    if (!memUser || !(await bcrypt.compare(password, memUser.passwordHash))) {
      res.status(401).json({ error: "Sai tên đăng nhập hoặc mật khẩu." });
      return;
    }
    const userObj = {
      id: memUser.id,
      username: memUser.username,
      displayName: memUser.displayName,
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
