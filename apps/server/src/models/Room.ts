import mongoose, { Schema } from "mongoose";

export interface IRoomDoc {
  roomId: string;
  roomName: string;
  hostName: string;
  videoUrl: string;
  controlMode: "host-only" | "everyone";
  passwordHash?: string;
  lastActiveAt: Date;
  createdAt: Date;
}

const roomSchema = new Schema<IRoomDoc>({
  roomId: { type: String, required: true, unique: true, index: true },
  roomName: { type: String, required: true },
  hostName: { type: String, required: true },
  videoUrl: { type: String, required: true },
  controlMode: {
    type: String,
    enum: ["host-only", "everyone"],
    default: "host-only",
  },
  passwordHash: { type: String },
  lastActiveAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

export const RoomModel = mongoose.model<IRoomDoc>("Room", roomSchema);
