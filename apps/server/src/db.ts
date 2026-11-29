import mongoose from "mongoose";

let connected = false;

export async function connectDB() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.warn(
      "[MongoDB] MONGODB_URI chưa được cấu hình trong apps/server/.env -> Chạy ở chế độ In-Memory tạm thời."
    );
    return;
  }

  try {
    await mongoose.connect(uri);
    connected = true;
    console.log("[MongoDB] Kết nối thành công!");
  } catch (err) {
    console.error("[MongoDB] Lỗi kết nối, fallback sang In-Memory:", err);
  }
}

export function isDbConnected(): boolean {
  return connected && mongoose.connection.readyState === 1;
}
