import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

const BASE_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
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
  iceCandidatePoolSize: 6,
};

type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

const TARGET_RELAY_SAMPLE_RATE = 16000;

function downsampleToInt16(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): ArrayBuffer {
  if (inputRate <= targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out.buffer;
  }
  const ratio = inputRate / targetRate;
  const newLen = Math.floor(input.length / ratio);
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.floor(i * ratio);
    const s = Math.max(-1, Math.min(1, input[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out.buffer;
}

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
  const audioCtxRef = useRef<AudioContext | null>(null);
  const relayTimersRef = useRef<Map<string, number>>(new Map());
  const relayPeersRef = useRef<Set<string>>(new Set());
  const relayProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const relaySourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const relayNextTimeRef = useRef<Map<string, number>>(new Map());

  const isDeafenedRef = useRef(false);
  isDeafenedRef.current = isDeafened;
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const mutedPeersRef = useRef<Record<string, boolean>>({});
  mutedPeersRef.current = mutedPeers;
  const peerVolumesRef = useRef<Record<string, number>>({});
  peerVolumesRef.current = peerVolumes;

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current && typeof window !== "undefined") {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        audioCtxRef.current = new Ctx();
      }
    }
    if (audioCtxRef.current?.state === "suspended") {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const stopRelayCapture = useCallback(() => {
    if (relayProcessorRef.current) {
      relayProcessorRef.current.disconnect();
      relayProcessorRef.current.onaudioprocess = null;
      relayProcessorRef.current = null;
    }
    if (relaySourceRef.current) {
      relaySourceRef.current.disconnect();
      relaySourceRef.current = null;
    }
  }, []);

  const startRelayCaptureIfNeeded = useCallback(() => {
    if (
      relayPeersRef.current.size === 0 ||
      relayProcessorRef.current ||
      !localStreamRef.current ||
      !socket
    ) {
      return;
    }
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const source = ctx.createMediaStreamSource(localStreamRef.current);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (ev) => {
      if (isMutedRef.current || relayPeersRef.current.size === 0) return;
      const channel = ev.inputBuffer.getChannelData(0);
      const pcm = downsampleToInt16(
        channel,
        ctx.sampleRate,
        TARGET_RELAY_SAMPLE_RATE
      );
      socket.emit("voice_pcm", {
        roomId,
        pcm,
        sampleRate: TARGET_RELAY_SAMPLE_RATE,
      });
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    relaySourceRef.current = source;
    relayProcessorRef.current = processor;
  }, [socket, roomId, ensureAudioContext]);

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

  const closePeer = useCallback(
    (peerId: string) => {
      const timer = relayTimersRef.current.get(peerId);
      if (timer) {
        window.clearTimeout(timer);
        relayTimersRef.current.delete(peerId);
      }
      relayPeersRef.current.delete(peerId);
      relayNextTimeRef.current.delete(peerId);
      if (relayPeersRef.current.size === 0) {
        stopRelayCapture();
      }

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
    },
    [stopRelayCapture]
  );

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

      // If WebRTC P2P cannot connect within 4.5s (strict NAT/firewall), activate Socket.IO audio relay
      const fallbackTimer = window.setTimeout(() => {
        const state = pc.iceConnectionState;
        if (state !== "connected" && state !== "completed") {
          relayPeersRef.current.add(peerId);
          startRelayCaptureIfNeeded();
        }
      }, 4500);
      relayTimersRef.current.set(peerId, fallbackTimer);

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
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          const timer = relayTimersRef.current.get(peerId);
          if (timer) {
            window.clearTimeout(timer);
            relayTimersRef.current.delete(peerId);
          }
          relayPeersRef.current.delete(peerId);
          if (relayPeersRef.current.size === 0) {
            stopRelayCapture();
          }
        } else if (state === "failed" || state === "disconnected") {
          relayPeersRef.current.add(peerId);
          startRelayCaptureIfNeeded();
          if (state === "failed") {
            pc.restartIce();
          }
        } else if (state === "closed") {
          closePeer(peerId);
        }
      };

      return pc;
    },
    [socket, closePeer, startRelayCaptureIfNeeded, stopRelayCapture]
  );

  const leaveVoice = useCallback(() => {
    socket?.emit("voice_leave", { roomId });
    stopRelayCapture();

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
  }, [socket, roomId, closePeer, stopRelayCapture]);

  const joinVoice = useCallback(async () => {
    if (!socket || inVoice) return;
    setVoiceError(null);
    ensureAudioContext();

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
  }, [socket, roomId, inVoice, selectedMicId, refreshDevices, ensureAudioContext]);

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
        if (relayProcessorRef.current) {
          stopRelayCapture();
          startRelayCaptureIfNeeded();
        }
      } catch {
        setVoiceError("Không thể chuyển sang micro đã chọn.");
        window.setTimeout(() => setVoiceError(null), 3000);
      }
    },
    [inVoice, isMuted, stopRelayCapture, startRelayCaptureIfNeeded]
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
        // Handle offer glare safely
        if (pc.signalingState !== "stable") {
          await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
        }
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
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(
            new RTCSessionDescription(data.signal.sdp)
          );
          await flushPendingCandidates(data.fromSocketId, pc);
        }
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

    const handleVoicePcm = (data: {
      fromSocketId: string;
      pcm: ArrayBuffer;
      sampleRate?: number;
    }) => {
      if (!localStreamRef.current) return;
      if (isDeafenedRef.current || mutedPeersRef.current[data.fromSocketId]) {
        return;
      }
      const vol = peerVolumesRef.current[data.fromSocketId] ?? 100;
      if (vol <= 0) return;

      const ctx = ensureAudioContext();
      if (!ctx) return;

      const int16 = new Int16Array(data.pcm);
      if (int16.length === 0) return;

      const sr = data.sampleRate || TARGET_RELAY_SAMPLE_RATE;
      const buffer = ctx.createBuffer(1, int16.length, sr);
      const ch = buffer.getChannelData(0);
      for (let i = 0; i < int16.length; i++) {
        ch[i] = int16[i] / 0x8000;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, vol / 100));

      src.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;
      const prevNext = relayNextTimeRef.current.get(data.fromSocketId) ?? now;
      const startAt = prevNext < now || prevNext - now > 0.4 ? now + 0.02 : prevNext;
      src.start(startAt);
      relayNextTimeRef.current.set(data.fromSocketId, startAt + buffer.duration);
    };

    const handleVoiceUserLeft = (data: { socketId: string }) => {
      closePeer(data.socketId);
    };

    socket.on("voice_peers", handleVoicePeers);
    socket.on("voice_signal", handleVoiceSignal);
    socket.on("voice_pcm", handleVoicePcm);
    socket.on("voice_user_left", handleVoiceUserLeft);

    return () => {
      socket.off("voice_peers", handleVoicePeers);
      socket.off("voice_signal", handleVoiceSignal);
      socket.off("voice_pcm", handleVoicePcm);
      socket.off("voice_user_left", handleVoiceUserLeft);
    };
  }, [
    socket,
    createPeerConnection,
    closePeer,
    flushPendingCandidates,
    ensureAudioContext,
  ]);

  useEffect(() => {
    return () => {
      stopRelayCapture();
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
  }, [closePeer, stopRelayCapture]);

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
