import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  ChevronDown,
  PhoneOff,
  Volume2,
  VolumeX,
  Check,
} from "lucide-react";
import type { RoomMember } from "../types/watchParty";

interface VoiceControlBarProps {
  inVoice: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  audioInputs: MediaDeviceInfo[];
  selectedMicId: string;
  voiceMembers: RoomMember[];
  selfSocketId?: string;
  mutedPeers: Record<string, boolean>;
  peerVolumes: Record<string, number>;
  onJoinVoice: () => void;
  onLeaveVoice: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleMutePeer: (socketId: string) => void;
  onSetPeerVolume: (socketId: string, volume: number) => void;
  onSwitchMic: (deviceId: string) => void;
}

export function VoiceControlBar({
  inVoice,
  isMuted,
  isDeafened,
  audioInputs,
  selectedMicId,
  voiceMembers,
  selfSocketId,
  mutedPeers,
  peerVolumes,
  onJoinVoice,
  onLeaveVoice,
  onToggleMute,
  onToggleDeafen,
  onToggleMutePeer,
  onSetPeerVolume,
  onSwitchMic,
}: VoiceControlBarProps) {
  const [openMenu, setOpenMenu] = useState<"mic" | "deafen" | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const otherVoiceMembers = voiceMembers.filter(
    (m) => m.socketId !== selfSocketId
  );

  if (!inVoice) {
    return (
      <button
        type="button"
        onClick={onJoinVoice}
        className="px-2.5 py-1.5 rounded-md bg-[#23A55A] hover:bg-[#1A8245] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
        title="Tham gia phòng thoại chung"
      >
        <Volume2 className="w-3.5 h-3.5" />
        Vào Voice
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5">
      {/* Split Mic Pill (Discord Style) */}
      <div
        className={`flex items-center rounded-lg overflow-hidden transition ${
          isMuted
            ? "bg-[#383A40] text-[#FA777C]"
            : "bg-[#2B2D31] text-[#DBDEE1]"
        }`}
      >
        <button
          type="button"
          onClick={onToggleMute}
          className="p-2 hover:bg-white/10 transition cursor-pointer"
          title={isMuted ? "Bật Mic của tôi" : "Tắt Mic của tôi"}
        >
          {isMuted ? (
            <MicOff className="w-4 h-4 text-[#FA777C]" />
          ) : (
            <Mic className="w-4 h-4 text-[#23A55A]" />
          )}
        </button>

        <div className="w-px h-5 bg-white/10" />

        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === "mic" ? null : "mic"))}
          className="px-1.5 py-2 hover:bg-white/10 transition cursor-pointer"
          title="Tùy chọn Micro"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 ${
              isMuted ? "text-[#FA777C]" : "text-[#B5BAC1]"
            }`}
          />
        </button>
      </div>

      {/* Split Headphone / Room Audio Pill (Discord Style) */}
      <div
        className={`flex items-center rounded-lg overflow-hidden transition ${
          isDeafened
            ? "bg-[#383A40] text-[#FA777C]"
            : "bg-[#2B2D31] text-[#DBDEE1]"
        }`}
      >
        <button
          type="button"
          onClick={onToggleDeafen}
          className="p-2 hover:bg-white/10 transition cursor-pointer"
          title={
            isDeafened
              ? "Bật lại âm thanh phòng"
              : "Tắt âm thanh cả phòng (Deafen)"
          }
        >
          {isDeafened ? (
            <HeadphoneOff className="w-4 h-4 text-[#FA777C]" />
          ) : (
            <Headphones className="w-4 h-4 text-[#DBDEE1]" />
          )}
        </button>

        <div className="w-px h-5 bg-white/10" />

        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === "deafen" ? null : "deafen"))}
          className="px-1.5 py-2 hover:bg-white/10 transition cursor-pointer"
          title="Tùy chọn âm thanh phòng & tắt tiếng từng người"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 ${
              isDeafened ? "text-[#FA777C]" : "text-[#B5BAC1]"
            }`}
          />
        </button>
      </div>

      {/* Mic Popover Menu */}
      {openMenu === "mic" && (
        <div className="absolute bottom-11 left-0 w-56 bg-[#111214] border border-[#2B2D31] rounded-lg shadow-2xl p-2 z-50 space-y-1.5 text-xs">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#949BA4]">
            Thiết bị Micro
          </div>
          {audioInputs.length === 0 ? (
            <div className="px-2 py-1 text-[#6D6F78]">
              {inVoice ? "Micro mặc định" : "Vào Voice để chọn thiết bị"}
            </div>
          ) : (
            audioInputs.map((dev, i) => {
              const active = selectedMicId === dev.deviceId || (!selectedMicId && i === 0);
              return (
                <button
                  key={dev.deviceId || i}
                  type="button"
                  onClick={() => {
                    onSwitchMic(dev.deviceId);
                    setOpenMenu(null);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[#5865F2] text-[#DBDEE1] hover:text-white text-left cursor-pointer"
                >
                  <span className="truncate">
                    {dev.label || `Microphone ${i + 1}`}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })
          )}

          <div className="h-px bg-[#2B2D31] my-1" />

          {inVoice ? (
            <button
              type="button"
              onClick={() => {
                onLeaveVoice();
                setOpenMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[#DA373C]/20 text-[#FA777C] cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Ngắt kết nối thoại
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onJoinVoice();
                setOpenMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[#23A55A]/20 text-[#6CE09A] cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Tham gia phòng thoại
            </button>
          )}
        </div>
      )}

      {/* Room Audio / Per-user Volume & Mute Popover Menu */}
      {openMenu === "deafen" && (
        <div className="absolute bottom-11 left-0 w-60 bg-[#111214] border border-[#2B2D31] rounded-lg shadow-2xl p-2 z-50 space-y-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onToggleDeafen();
            }}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-[#2B2D31] text-[#DBDEE1] cursor-pointer"
          >
            <span>Tắt âm thanh cả phòng</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                isDeafened
                  ? "bg-[#DA373C]/25 text-[#FA777C]"
                  : "bg-[#23A55A]/20 text-[#6CE09A]"
              }`}
            >
              {isDeafened ? "ĐANG TẮT" : "ĐANG BẬT"}
            </span>
          </button>

          <div className="h-px bg-[#2B2D31] my-1" />

          <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#949BA4]">
            Âm lượng từng người ({otherVoiceMembers.length})
          </div>
          {otherVoiceMembers.length === 0 ? (
            <div className="px-2 py-1 text-[#6D6F78]">
              Chưa có ai khác trong Voice
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto px-1">
              {otherVoiceMembers.map((m) => {
                const peerMuted = Boolean(mutedPeers[m.socketId]);
                const vol = peerMuted ? 0 : peerVolumes[m.socketId] ?? 100;
                return (
                  <div
                    key={m.socketId}
                    className="p-1.5 rounded bg-[#1E1F22] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[#DBDEE1]">
                        {m.nickname}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleMutePeer(m.socketId)}
                        className="inline-flex items-center gap-1 text-[11px] cursor-pointer shrink-0"
                        title={peerMuted ? "Bỏ tắt tiếng" : "Tắt tiếng nhanh"}
                      >
                        {peerMuted || vol === 0 ? (
                          <VolumeX className="w-3.5 h-3.5 text-[#FA777C]" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#23A55A]" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={vol}
                        onChange={(e) =>
                          onSetPeerVolume(m.socketId, Number(e.target.value))
                        }
                        className="flex-1 h-1.5 accent-[#5865F2] cursor-pointer"
                      />
                      <span className="w-8 text-right font-mono text-[10px] text-[#949BA4]">
                        {vol}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
