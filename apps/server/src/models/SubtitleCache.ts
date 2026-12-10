import mongoose, { Schema } from "mongoose";
import type { SubtitleCue } from "../services/subtitleService.js";

export interface ISubtitleCache {
  videoKey: string;
  targetLang: string;
  provider: string;
  cues: SubtitleCue[];
  createdAt: Date;
}

const subtitleCacheSchema = new Schema<ISubtitleCache>({
  videoKey: { type: String, required: true, index: true },
  targetLang: { type: String, required: true },
  provider: { type: String, required: true },
  cues: [
    {
      start: Number,
      end: Number,
      original: String,
      translated: String,
    },
  ],
  createdAt: { type: Date, default: Date.now },
});

subtitleCacheSchema.index({ videoKey: 1, targetLang: 1 }, { unique: true });

export const SubtitleCacheModel = mongoose.model<ISubtitleCache>(
  "SubtitleCache",
  subtitleCacheSchema
);
