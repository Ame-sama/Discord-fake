export type VideoType = "youtube" | "html5" | "bilibili";
export type ControlMode = "host-only" | "everyone";

export interface VideoState {
  videoUrl: string;
  videoType: VideoType;
  videoIdOrSrc: string;
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  updatedAt: number;
}

export interface RoomMember {
  socketId: string;
  nickname: string;
  isHost: boolean;
  inVoice?: boolean;
  isMuted?: boolean;
  joinedAt: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderSocketId: string;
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
  createdAt: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  sender: string;
  xPercent: number;
}

export interface SubtitleCue {
  start: number;
  end: number;
  original: string;
  translated: string;
}

export interface LiveSubtitleCue {
  original: string;
  translated: string;
  targetLang: string;
  provider?: string;
  sender?: string;
  createdAt: number;
}

export interface RoomState {
  roomId: string;
  roomName: string;
  hostSocketId: string;
  controlMode: ControlMode;
  videoState: VideoState;
  members: RoomMember[];
  messages: ChatMessage[];
  subtitles?: SubtitleCue[];
  subtitleLang?: string;
}

export interface SyncMetrics {
  lastDriftMs: number;
  avgDriftMs: number;
  syncCount: number;
}
