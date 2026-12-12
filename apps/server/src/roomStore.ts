import type { SubtitleCue } from "./services/subtitleService.js";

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

export interface RoomState {
  roomId: string;
  roomName: string;
  hostSocketId: string;
  pendingHostNickname?: string;
  kickedBans?: Map<string, number>;
  controlMode: ControlMode;
  passwordHash?: string;
  videoState: VideoState;
  members: RoomMember[];
  messages: ChatMessage[];
  subtitles?: SubtitleCue[];
  subtitleLang?: string;
}

const DEFAULT_VIDEO_URL = "https://www.youtube.com/watch?v=jfKfPfyJRdk";

export function parseVideoUrl(url: string): {
  videoType: VideoType;
  videoIdOrSrc: string;
} {
  const trimmed = url.trim();
  const ytMatch = trimmed.match(
    /^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]{11}).*/
  );
  if (ytMatch && ytMatch[1]) {
    return { videoType: "youtube", videoIdOrSrc: ytMatch[1] };
  }

  // Bilibili.tv (International / VN): https://www.bilibili.tv/vi/video/2049708045 or /vi/play/123/456
  if (/bilibili\.tv/i.test(trimmed)) {
    const langMatch = trimmed.match(/bilibili\.tv\/([a-z]{2})\//i);
    const lang = langMatch ? langMatch[1] : "vi";
    const videoMatch = trimmed.match(/\/video\/(\d+)/i);
    const playEpMatch = trimmed.match(/\/play\/\d+\/(\d+)/i);
    const embedMatch = trimmed.match(/\/embed\/(\d+)/i);

    const id = videoMatch?.[1] || playEpMatch?.[1] || embedMatch?.[1];
    if (id) {
      return {
        videoType: "bilibili",
        videoIdOrSrc: `https://www.bilibili.tv/${lang}/embed/${id}`,
      };
    }
    return {
      videoType: "bilibili",
      videoIdOrSrc: trimmed,
    };
  }

  // Bilibili.com (CN): https://www.bilibili.com/video/BV1xx411c7mD/?p=2
  if (/bilibili\.com/i.test(trimmed)) {
    const bvMatch = trimmed.match(/(BV[a-zA-Z0-9]+)/);
    const avMatch = trimmed.match(/\/video\/av(\d+)/i);
    const pageMatch = trimmed.match(/[?&]p=(\d+)/);
    const page = pageMatch ? pageMatch[1] : "1";

    if (bvMatch && bvMatch[1]) {
      return {
        videoType: "bilibili",
        videoIdOrSrc: `https://player.bilibili.com/player.html?bvid=${bvMatch[1]}&page=${page}&high_quality=1&danmaku=0`,
      };
    }
    if (avMatch && avMatch[1]) {
      return {
        videoType: "bilibili",
        videoIdOrSrc: `https://player.bilibili.com/player.html?aid=${avMatch[1]}&page=${page}&high_quality=1&danmaku=0`,
      };
    }
    if (trimmed.includes("player.bilibili.com")) {
      return {
        videoType: "bilibili",
        videoIdOrSrc: trimmed,
      };
    }
  }

  return { videoType: "html5", videoIdOrSrc: trimmed };
}

class RoomStore {
  private rooms = new Map<string, RoomState>();

  getRoom(roomId: string): RoomState | undefined {
    return this.rooms.get(roomId);
  }

  getAllPublicRooms() {
    return Array.from(this.rooms.values()).map((r) => ({
      roomId: r.roomId,
      roomName: r.roomName,
      memberCount: r.members.length,
      hostName: r.members.find((m) => m.isHost)?.nickname || "Host",
      videoUrl: r.videoState.videoUrl,
      isPlaying: r.videoState.isPlaying,
      hasPassword: Boolean(r.passwordHash),
    }));
  }

  joinRoom(
    roomId: string,
    socketId: string,
    nickname: string,
    options?: {
      roomName?: string;
      passwordHash?: string;
      videoUrl?: string;
      controlMode?: ControlMode;
      initialMessages?: ChatMessage[];
    }
  ): { room: RoomState; member: RoomMember; isNewRoom: boolean } {
    let room = this.rooms.get(roomId);
    let isNewRoom = false;

    if (!room) {
      isNewRoom = true;
      const parsed = parseVideoUrl(options?.videoUrl || DEFAULT_VIDEO_URL);
      room = {
        roomId,
        roomName: options?.roomName?.trim() || `Phòng #${roomId}`,
        hostSocketId: socketId,
        controlMode: options?.controlMode || "host-only",
        passwordHash: options?.passwordHash,
        videoState: {
          videoUrl: options?.videoUrl || DEFAULT_VIDEO_URL,
          videoType: parsed.videoType,
          videoIdOrSrc: parsed.videoIdOrSrc,
          isPlaying: false,
          currentTime: 0,
          playbackRate: 1,
          updatedAt: Date.now(),
        },
        members: [],
        messages: options?.initialMessages || [],
      };
      this.rooms.set(roomId, room);
    }

    const cleanNick = nickname.trim() || "Guest";
    const existingIndex = room.members.findIndex((m) => m.socketId === socketId);
    const isReturningHost =
      Boolean(room.pendingHostNickname) &&
      cleanNick.toLowerCase() === room.pendingHostNickname!.toLowerCase();
    const isHost =
      room.members.length === 0 ||
      room.hostSocketId === socketId ||
      isReturningHost;
    if (isHost) {
      room.hostSocketId = socketId;
      room.pendingHostNickname = undefined;
    }

    const member: RoomMember = {
      socketId,
      nickname: cleanNick,
      isHost,
      joinedAt: Date.now(),
    };

    if (existingIndex >= 0) {
      room.members[existingIndex] = member;
    } else {
      room.members.push(member);
    }

    return { room, member, isNewRoom };
  }

  leaveRoom(socketId: string): {
    roomId: string;
    room?: RoomState;
    hostLeft?: boolean;
    silentLeave?: boolean;
    leftNickname?: string;
  } | null {
    for (const [roomId, room] of this.rooms.entries()) {
      const idx = room.members.findIndex((m) => m.socketId === socketId);
      if (idx === -1) continue;

      const wasHost = room.members[idx].isHost;
      const leftNickname = room.members[idx].nickname;
      room.members.splice(idx, 1);

      if (room.members.length === 0) {
        this.rooms.delete(roomId);
        return { roomId, leftNickname };
      }

      const sameNickMember = room.members.find(
        (m) =>
          m.nickname.trim().toLowerCase() === leftNickname.trim().toLowerCase()
      );

      let hostLeft = false;
      if (wasHost) {
        if (sameNickMember) {
          sameNickMember.isHost = true;
          room.hostSocketId = sameNickMember.socketId;
          room.pendingHostNickname = undefined;
        } else {
          room.hostSocketId = "";
          room.pendingHostNickname = leftNickname;
          hostLeft = true;
        }
      }

      return {
        roomId,
        room,
        hostLeft,
        silentLeave: Boolean(sameNickMember),
        leftNickname,
      };
    }
    return null;
  }

  promotePendingHost(roomId: string): {
    room: RoomState;
    newHost: RoomMember;
  } | null {
    const room = this.rooms.get(roomId);
    if (!room || room.members.length === 0 || room.hostSocketId) return null;
    room.members[0].isHost = true;
    room.hostSocketId = room.members[0].socketId;
    room.pendingHostNickname = undefined;
    return { room, newHost: room.members[0] };
  }

  checkBan(roomId: string, nickname: string): number {
    const room = this.rooms.get(roomId);
    if (!room?.kickedBans) return 0;
    const key = (nickname.trim() || "Guest").toLowerCase();
    const until = room.kickedBans.get(key);
    if (!until) return 0;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      room.kickedBans.delete(key);
      return 0;
    }
    return remaining;
  }

  kickMember(
    roomId: string,
    hostSocketId: string,
    targetSocketId: string,
    durationMinutes: number
  ): {
    room: RoomState;
    kickedNickname: string;
    durationMinutes: number;
  } | null {
    const room = this.rooms.get(roomId);
    if (!room || room.hostSocketId !== hostSocketId) return null;
    if (hostSocketId === targetSocketId) return null;

    const idx = room.members.findIndex((m) => m.socketId === targetSocketId);
    if (idx === -1) return null;

    const kickedNickname = room.members[idx].nickname;
    room.members.splice(idx, 1);

    const mins = Math.max(0.5, Math.min(1440, Number(durationMinutes) || 5));
    if (!room.kickedBans) room.kickedBans = new Map();
    room.kickedBans.set(kickedNickname.trim().toLowerCase(), Date.now() + mins * 60_000);

    return { room, kickedNickname, durationMinutes: mins };
  }

  getMember(roomId: string, socketId: string): RoomMember | undefined {
    const room = this.rooms.get(roomId);
    return room?.members.find((m) => m.socketId === socketId);
  }

  addMessage(roomId: string, message: ChatMessage) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.messages.push(message);
    if (room.messages.length > 100) {
      room.messages.shift();
    }
  }

  canControl(room: RoomState, socketId: string): boolean {
    return room.controlMode === "everyone" || room.hostSocketId === socketId;
  }

  transferHost(
    roomId: string,
    currentHostSocketId: string,
    targetSocketId: string
  ): {
    room: RoomState;
    oldHostName: string;
    newHostName: string;
  } | null {
    const room = this.rooms.get(roomId);
    if (!room || room.hostSocketId !== currentHostSocketId) return null;
    if (currentHostSocketId === targetSocketId) return null;

    const oldHost = room.members.find((m) => m.socketId === currentHostSocketId);
    const newHost = room.members.find((m) => m.socketId === targetSocketId);
    if (!oldHost || !newHost) return null;

    oldHost.isHost = false;
    newHost.isHost = true;
    room.hostSocketId = newHost.socketId;

    return {
      room,
      oldHostName: oldHost.nickname,
      newHostName: newHost.nickname,
    };
  }
}

export const roomStore = new RoomStore();
