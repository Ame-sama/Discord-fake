import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export function useVoiceChat(socket: Socket | null, roomId: string) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const isDeafenedRef = useRef(false);
  isDeafenedRef.current = isDeafened;

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElsRef.current.delete(peerId);
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string) => {
      if (peersRef.current.has(peerId)) {
        return peersRef.current.get(peerId)!;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit("voice_signal", {
            toSocketId: peerId,
            signal: { type: "candidate", candidate: event.candidate.toJSON() },
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;

        let audio = audioElsRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement("audio");
          audio.autoplay = true;
          audio.setAttribute("playsinline", "true");
          document.body.appendChild(audio);
          audioElsRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.muted = isDeafenedRef.current;
        audio.play().catch(() => {
          // Ignore autoplay restriction if triggered before gesture
        });
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          closePeer(peerId);
        }
      };

      return pc;
    },
    [socket, closePeer]
  );

  const leaveVoice = useCallback(() => {
    socket?.emit("voice_leave", { roomId });

    for (const peerId of Array.from(peersRef.current.keys())) {
      closePeer(peerId);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }

    setInVoice(false);
    setIsMuted(false);
  }, [socket, roomId, closePeer]);

  const joinVoice = useCallback(async () => {
    if (!socket || inVoice) return;
    setVoiceError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;
      setInVoice(true);
      setIsMuted(false);
      socket.emit("voice_join", { roomId });
    } catch {
      setVoiceError(
        "Không thể truy cập Micro. Hãy cấp quyền Micro trên trình duyệt."
      );
      window.setTimeout(() => setVoiceError(null), 4000);
    }
  }, [socket, roomId, inVoice]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    for (const track of localStreamRef.current.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setIsMuted(nextMuted);
    socket?.emit("voice_mute_state", { roomId, isMuted: nextMuted });
  }, [isMuted, socket, roomId]);

  const toggleDeafen = useCallback(() => {
    const nextDeaf = !isDeafened;
    setIsDeafened(nextDeaf);
    for (const audio of audioElsRef.current.values()) {
      audio.muted = nextDeaf;
    }
  }, [isDeafened]);

  useEffect(() => {
    if (!socket) return;

    const handleVoicePeers = async (data: {
      peers: Array<{ socketId: string }>;
    }) => {
      for (const peer of data.peers) {
        const pc = createPeerConnection(peer.socketId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("voice_signal", {
          toSocketId: peer.socketId,
          signal: { type: "offer", sdp: offer },
        });
      }
    };

    const handleVoiceSignal = async (data: {
      fromSocketId: string;
      signal: SignalPayload;
    }) => {
      if (!localStreamRef.current) return;
      const pc = createPeerConnection(data.fromSocketId);

      if (data.signal.type === "offer") {
        await pc.setRemoteDescription(new RTCSessionDescription(data.signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("voice_signal", {
          toSocketId: data.fromSocketId,
          signal: { type: "answer", sdp: answer },
        });
      } else if (data.signal.type === "answer") {
        await pc.setRemoteDescription(new RTCSessionDescription(data.signal.sdp));
      } else if (data.signal.type === "candidate") {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate));
        } catch {
          // Ignore stale ICE candidates
        }
      }
    };

    const handleVoiceUserLeft = (data: { socketId: string }) => {
      closePeer(data.socketId);
    };

    socket.on("voice_peers", handleVoicePeers);
    socket.on("voice_signal", handleVoiceSignal);
    socket.on("voice_user_left", handleVoiceUserLeft);

    return () => {
      socket.off("voice_peers", handleVoicePeers);
      socket.off("voice_signal", handleVoiceSignal);
      socket.off("voice_user_left", handleVoiceUserLeft);
    };
  }, [socket, createPeerConnection, closePeer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      for (const peerId of Array.from(peersRef.current.keys())) {
        closePeer(peerId);
      }
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          track.stop();
        }
        localStreamRef.current = null;
      }
    };
  }, [closePeer]);

  return {
    inVoice,
    isMuted,
    isDeafened,
    voiceError,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
  };
}
