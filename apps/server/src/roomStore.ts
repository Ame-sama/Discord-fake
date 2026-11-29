export type VideoType = "youtube" | "html5";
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
  controlMode: ControlMode;
  passwordHash?: string;
  videoState: VideoState;
  members: RoomMember[];
  messages: ChatMessage[];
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

    const existingIndex = room.members.findIndex((m) => m.socketId === socketId);
    const isHost = room.members.length === 0 || room.hostSocketId === socketId;
    if (isHost) {
      room.hostSocketId = socketId;
    }

    const member: RoomMember = {
      socketId,
      nickname: nickname.trim() || "Guest",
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
    newHostId?: string;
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

      let newHostId: string | undefined;
      if (wasHost) {
        room.members[0].isHost = true;
        room.hostSocketId = room.members[0].socketId;
        newHostId = room.hostSocketId;
      }

      return { roomId, room, newHostId, leftNickname };
    }
    return null;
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
}

export const roomStore = new RoomStore();
