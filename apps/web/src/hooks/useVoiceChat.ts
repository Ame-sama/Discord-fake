import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

const BASE_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  // Free OpenRelay TURN servers for symmetric NAT / different networks
  {
    urls: "turn:openrelay.metered.ca:80",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443?transport=tcp",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

if (import.meta.env.VITE_TURN_URL) {
  BASE_ICE_SERVERS.push({
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USER || "",
    credential: import.meta.env.VITE_TURN_PASS || "",
  });
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: BASE_ICE_SERVERS,
  iceCandidatePoolSize: 10,
};

type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export function useVoiceChat(socket: Socket | null, roomId: string) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [mutedPeers, setMutedPeers] = useState<Record<string, boolean>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(
    new Map()
  );
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const isDeafenedRef = useRef(false);
  isDeafenedRef.current = isDeafened;
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const mutedPeersRef = useRef<Record<string, boolean>>({});
  mutedPeersRef.current = mutedPeers;
  const peerVolumesRef = useRef<Record<string, number>>({});
  peerVolumesRef.current = peerVolumes;

  const refreshDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === "audioinput");
      setAudioInputs(mics);
    } catch {
      // Ignore enumerateDevices error
    }
  }, []);

  const syncAudioMuteStates = useCallback(() => {
    for (const [peerId, audio] of audioElsRef.current.entries()) {
      audio.muted =
        isDeafenedRef.current || Boolean(mutedPeersRef.current[peerId]);
      const vol = peerVolumesRef.current[peerId] ?? 100;
      audio.volume = Math.max(0, Math.min(1, vol / 100));
    }
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingCandidatesRef.current.delete(peerId);
    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElsRef.current.delete(peerId);
    }
  }, []);

  const flushPendingCandidates = useCallback(
    async (peerId: string, pc: RTCPeerConnection) => {
      const queued = pendingCandidatesRef.current.get(peerId);
      if (!queued || queued.length === 0) return;
      pendingCandidatesRef.current.delete(peerId);

      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore invalid candidate
        }
      }
    },
    []
  );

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
        const stream = event.streams[0] || new MediaStream([event.track]);

        let audio = audioElsRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement("audio");
          audio.autoplay = true;
          audio.setAttribute("playsinline", "true");
          document.body.appendChild(audio);
          audioElsRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.muted =
          isDeafenedRef.current || Boolean(mutedPeersRef.current[peerId]);
        const vol = peerVolumesRef.current[peerId] ?? 100;
        audio.volume = Math.max(0, Math.min(1, vol / 100));
        audio.play().catch((err) => {
          console.warn("[Voice] Autoplay blocked:", err);
        });
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "failed") {
          pc.restartIce();
        } else if (pc.iceConnectionState === "closed") {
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
  }, [socket, roomId, closePeer]);

  const joinVoice = useCallback(async () => {
    if (!socket || inVoice) return;
    setVoiceError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      const mutedBeforeJoin = isMutedRef.current;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !mutedBeforeJoin;
      }

      localStreamRef.current = stream;
      setInVoice(true);
      await refreshDevices();
      socket.emit("voice_join", { roomId, isMuted: mutedBeforeJoin });
    } catch {
      setVoiceError(
        "Không thể truy cập Micro. Hãy cấp quyền Micro trên trình duyệt."
      );
      window.setTimeout(() => setVoiceError(null), 4000);
    }
  }, [socket, roomId, inVoice, selectedMicId, refreshDevices]);

  const switchMicrophone = useCallback(
    async (deviceId: string) => {
      setSelectedMicId(deviceId);
      if (!inVoice || !localStreamRef.current) return;

      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: { exact: deviceId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        const newTrack = newStream.getAudioTracks()[0];
        if (!newTrack) return;

        newTrack.enabled = !isMuted;

        for (const pc of peersRef.current.values()) {
          const sender = pc
            .getSenders()
            .find((s) => s.track && s.track.kind === "audio");
          if (sender) {
            await sender.replaceTrack(newTrack);
          }
        }

        for (const oldTrack of localStreamRef.current.getTracks()) {
          oldTrack.stop();
        }
        localStreamRef.current = newStream;
      } catch {
        setVoiceError("Không thể chuyển sang micro đã chọn.");
        window.setTimeout(() => setVoiceError(null), 3000);
      }
    },
    [inVoice, isMuted]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
      socket?.emit("voice_mute_state", { roomId, isMuted: nextMuted });
    }
  }, [isMuted, socket, roomId]);

  const toggleDeafen = useCallback(() => {
    const nextDeaf = !isDeafened;
    isDeafenedRef.current = nextDeaf;
    setIsDeafened(nextDeaf);
    syncAudioMuteStates();
  }, [isDeafened, syncAudioMuteStates]);

  const toggleMutePeer = useCallback(
    (peerId: string) => {
      const next = {
        ...mutedPeersRef.current,
        [peerId]: !mutedPeersRef.current[peerId],
      };
      mutedPeersRef.current = next;
      setMutedPeers(next);
      syncAudioMuteStates();
    },
    [syncAudioMuteStates]
  );

  const setPeerVolume = useCallback((peerId: string, volume: number) => {
    const clamped = Math.max(0, Math.min(100, volume));
    const nextVols = { ...peerVolumesRef.current, [peerId]: clamped };
    peerVolumesRef.current = nextVols;
    setPeerVolumes(nextVols);

    if (clamped > 0 && mutedPeersRef.current[peerId]) {
      const nextMuted = { ...mutedPeersRef.current, [peerId]: false };
      mutedPeersRef.current = nextMuted;
      setMutedPeers(nextMuted);
    }

    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      audio.volume = clamped / 100;
      audio.muted =
        isDeafenedRef.current ||
        clamped === 0 ||
        Boolean(mutedPeersRef.current[peerId]);
    }
  }, []);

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
        await pc.setRemoteDescription(
          new RTCSessionDescription(data.signal.sdp)
        );
        await flushPendingCandidates(data.fromSocketId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("voice_signal", {
          toSocketId: data.fromSocketId,
          signal: { type: "answer", sdp: answer },
        });
      } else if (data.signal.type === "answer") {
        await pc.setRemoteDescription(
          new RTCSessionDescription(data.signal.sdp)
        );
        await flushPendingCandidates(data.fromSocketId, pc);
      } else if (data.signal.type === "candidate") {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(
              new RTCIceCandidate(data.signal.candidate)
            );
          } catch {
            // Ignore invalid ICE candidate
          }
        } else {
          const queue =
            pendingCandidatesRef.current.get(data.fromSocketId) || [];
          queue.push(data.signal.candidate);
          pendingCandidatesRef.current.set(data.fromSocketId, queue);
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
  }, [socket, createPeerConnection, closePeer, flushPendingCandidates]);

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
    mutedPeers,
    peerVolumes,
    audioInputs,
    selectedMicId,
    voiceError,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    toggleMutePeer,
    setPeerVolume,
    switchMicrophone,
  };
}
