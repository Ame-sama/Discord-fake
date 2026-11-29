import mongoose, { Schema } from "mongoose";

export interface IMessageDoc {
  msgId: string;
  roomId: string;
  sender: string;
  isHost: boolean;
  text: string;
  videoTime?: number;
  replyTo?: {
    id: string;
    sender: string;
    text: string;
  };
  type: "user" | "system";
  sentiment?: "positive" | "neutral" | "negative";
  isToxic?: boolean;
  createdAt: number;
}

const messageSchema = new Schema<IMessageDoc>({
  msgId: { type: String, required: true, unique: true },
  roomId: { type: String, required: true, index: true },
  sender: { type: String, required: true },
  isHost: { type: Boolean, default: false },
  text: { type: String, required: true },
  videoTime: { type: Number },
  replyTo: {
    id: String,
    sender: String,
    text: String,
  },
  type: { type: String, enum: ["user", "system"], default: "user" },
  sentiment: { type: String, enum: ["positive", "neutral", "negative"] },
  isToxic: { type: Boolean, default: false },
  createdAt: { type: Number, required: true, index: true },
});

export const MessageModel = mongoose.model<IMessageDoc>(
  "Message",
  messageSchema
);
