import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { VideoState } from "../types/watchParty";

export interface VideoPlayerHandle {
  applyRemoteState: (state: VideoState, targetTime: number, forceSeek?: boolean) => number;
  getCurrentTime: () => number;
  getIsPlaying: () => boolean;
  getPlaybackRate: () => number;
}

interface VideoPlayerProps {
  videoState: VideoState;
  canControl: boolean;
  duckAudio?: boolean;
  onLocalAction: (
    action: "play" | "pause" | "seek" | "rate",
    currentTime: number,
    playbackRate?: number
  ) => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: Record<string, unknown>
      ) => YTPlayer;
      PlayerState: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  getVolume?: () => number;
  setVolume?: (volume: number) => void;
  mute: () => void;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      resolve();
    };
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  });

  return ytApiPromise;
}

const DRIFT_SEEK_THRESHOLD_SEC = 0.6;

export const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(
  ({ videoState, canControl, duckAudio = false, onLocalAction }, ref) => {
    const ytContainerRef = useRef<HTMLDivElement | null>(null);
    const ytPlayerRef = useRef<YTPlayer | null>(null);
    const html5Ref = useRef<HTMLVideoElement | null>(null);

    const isRemoteUpdateRef = useRef(false);
    const remoteLockTimerRef = useRef<number | null>(null);
    const lastYtTimeRef = useRef(0);
    const ytReadyRef = useRef(false);
    const hasPlayedOnceRef = useRef(false);
    const videoLoadedAtRef = useRef(Date.now());
    const [ytReady, setYtReady] = useState(false);
    const savedVolumeRef = useRef<{ yt: number | null; html5: number | null }>({
      yt: null,
      html5: null,
    });
    const isDuckedRef = useRef(false);

    // Keep latest callbacks in refs to avoid recreating YT player
    const onLocalActionRef = useRef(onLocalAction);
    onLocalActionRef.current = onLocalAction;
    const canControlRef = useRef(canControl);
    canControlRef.current = canControl;
    const videoStateRef = useRef(videoState);
    videoStateRef.current = videoState;

    const lockRemoteUpdates = (ms = 650) => {
      isRemoteUpdateRef.current = true;
      if (remoteLockTimerRef.current) {
        window.clearTimeout(remoteLockTimerRef.current);
      }
      remoteLockTimerRef.current = window.setTimeout(() => {
        isRemoteUpdateRef.current = false;
      }, ms);
    };

    // Initialize YouTube Player when videoType === 'youtube'
    useEffect(() => {
      hasPlayedOnceRef.current = false;
      videoLoadedAtRef.current = Date.now();
      if (videoState.videoType !== "youtube") {
        if (ytPlayerRef.current) {
          ytPlayerRef.current.destroy();
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
          setYtReady(false);
        }
        return;
      }

      let cancelled = false;

      loadYouTubeIframeApi().then(() => {
        if (cancelled || !ytContainerRef.current || !window.YT) return;

        // Only reuse existing player if onReady has already fired
        if (
          ytPlayerRef.current &&
          ytReadyRef.current &&
          typeof ytPlayerRef.current.loadVideoById === "function"
        ) {
          lockRemoteUpdates(800);
          if (videoStateRef.current.isPlaying) {
            ytPlayerRef.current.loadVideoById(
              videoState.videoIdOrSrc,
              videoStateRef.current.currentTime
            );
          } else {
            ytPlayerRef.current.cueVideoById(
              videoState.videoIdOrSrc,
              videoStateRef.current.currentTime
            );
          }
          return;
        }

        // Destroy half-initialized player if videoId changed before onReady
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            // Ignore destroy error on unready player
          }
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
          setYtReady(false);
        }

        const playerDiv = document.createElement("div");
        ytContainerRef.current.innerHTML = "";
        ytContainerRef.current.appendChild(playerDiv);

        ytPlayerRef.current = new window.YT.Player(playerDiv, {
          videoId: videoState.videoIdOrSrc,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 0,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: (event: { target: YTPlayer }) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              setYtReady(true);
              lockRemoteUpdates(1500);
              const vs = videoStateRef.current;
              if (vs.videoIdOrSrc !== videoState.videoIdOrSrc) {
                if (vs.isPlaying) {
                  event.target.loadVideoById(vs.videoIdOrSrc, vs.currentTime);
                } else {
                  event.target.cueVideoById(vs.videoIdOrSrc, vs.currentTime);
                }
                return;
              }
              if (vs.currentTime > 0) {
                event.target.seekTo(vs.currentTime, true);
              }
              if (vs.isPlaying) {
                event.target.playVideo();
              }
            },
            onStateChange: (event: { data: number; target: YTPlayer }) => {
              if (isRemoteUpdateRef.current) return;
              if (!canControlRef.current) return;

              const YTState = window.YT?.PlayerState;
              if (!YTState) return;

              const currentTime = event.target.getCurrentTime();
              const rate = event.target.getPlaybackRate();

              if (event.data === YTState.PLAYING) {
                hasPlayedOnceRef.current = true;
                // Detect if user seeked significantly before playing
                if (Math.abs(currentTime - lastYtTimeRef.current) > 1.5) {
                  onLocalActionRef.current("seek", currentTime, rate);
                }
                onLocalActionRef.current("play", currentTime, rate);
              } else if (event.data === YTState.PAUSED) {
                // Ignore spurious PAUSED events on initial join / blocked autoplay
                if (
                  !hasPlayedOnceRef.current ||
                  Date.now() - videoLoadedAtRef.current < 2500 ||
                  !videoStateRef.current.isPlaying
                ) {
                  return;
                }
                onLocalActionRef.current("pause", currentTime, rate);
              }
              lastYtTimeRef.current = currentTime;
            },
            onPlaybackRateChange: (event: { data: number; target: YTPlayer }) => {
              if (isRemoteUpdateRef.current || !canControlRef.current) return;
              onLocalActionRef.current(
                "rate",
                event.target.getCurrentTime(),
                event.data
              );
            },
          },
        });
      });

      return () => {
        cancelled = true;
      };
    }, [videoState.videoType, videoState.videoIdOrSrc]);

    // Auto-duck original video volume while AI dubbing (TTS) is active
    useEffect(() => {
      if (duckAudio && !isDuckedRef.current) {
        if (videoState.videoType === "youtube" && ytPlayerRef.current?.setVolume) {
          const prev = ytPlayerRef.current.getVolume?.() ?? 100;
          savedVolumeRef.current.yt = prev;
          ytPlayerRef.current.setVolume(Math.min(prev, 22));
        } else if (videoState.videoType === "html5" && html5Ref.current) {
          const prev = html5Ref.current.volume;
          savedVolumeRef.current.html5 = prev;
          html5Ref.current.volume = Math.min(prev, 0.22);
        }
        isDuckedRef.current = true;
      } else if (!duckAudio && isDuckedRef.current) {
        if (
          videoState.videoType === "youtube" &&
          ytPlayerRef.current?.setVolume &&
          savedVolumeRef.current.yt !== null
        ) {
          ytPlayerRef.current.setVolume(savedVolumeRef.current.yt);
        } else if (
          videoState.videoType === "html5" &&
          html5Ref.current &&
          savedVolumeRef.current.html5 !== null
        ) {
          html5Ref.current.volume = savedVolumeRef.current.html5;
        }
        savedVolumeRef.current = { yt: null, html5: null };
        isDuckedRef.current = false;
      }
    }, [duckAudio, ytReady, videoState.videoType]);

    // Periodic YT seek detector (when user scrubs timeline while playing/paused)
    useEffect(() => {
      if (videoState.videoType !== "youtube" || !ytReady) return;
      const timer = window.setInterval(() => {
        const player = ytPlayerRef.current;
        if (!player || isRemoteUpdateRef.current) return;
        const cur = player.getCurrentTime();
        const diff = Math.abs(cur - lastYtTimeRef.current);
        // Normal playback advances ~0.5s per 500ms tick; > 2.2s indicates manual seek
        if (diff > 2.2 && canControlRef.current) {
          onLocalActionRef.current("seek", cur, player.getPlaybackRate());
        }
        lastYtTimeRef.current = cur;
      }, 500);
      return () => window.clearInterval(timer);
    }, [videoState.videoType, ytReady]);

    useImperativeHandle(ref, () => ({
      applyRemoteState(state: VideoState, targetTime: number, forceSeek = false) {
        lockRemoteUpdates(700);

        if (state.videoType === "youtube") {
          const player = ytPlayerRef.current;
          if (!player || typeof player.getCurrentTime !== "function") return 0;

          const current = player.getCurrentTime();
          const driftSec = Math.abs(current - targetTime);

          if (forceSeek || driftSec >= DRIFT_SEEK_THRESHOLD_SEC) {
            player.seekTo(targetTime, true);
            lastYtTimeRef.current = targetTime;
          }

          if (player.getPlaybackRate() !== state.playbackRate) {
            player.setPlaybackRate(state.playbackRate);
          }

          const YTState = window.YT?.PlayerState;
          if (YTState) {
            const pState = player.getPlayerState();
            if (state.isPlaying && pState !== YTState.PLAYING) {
              player.playVideo();
            } else if (!state.isPlaying && pState === YTState.PLAYING) {
              player.pauseVideo();
            }
          }
          return Math.round(driftSec * 1000);
        } else {
          const video = html5Ref.current;
          if (!video) return 0;

          const driftSec = Math.abs(video.currentTime - targetTime);
          if (forceSeek || driftSec >= DRIFT_SEEK_THRESHOLD_SEC) {
            video.currentTime = targetTime;
          }
          if (video.playbackRate !== state.playbackRate) {
            video.playbackRate = state.playbackRate;
          }
          if (state.isPlaying && video.paused) {
            video.play().catch(() => {
              // Autoplay might be blocked before user interaction; user can click Resync
            });
          } else if (!state.isPlaying && !video.paused) {
            video.pause();
          }
          return Math.round(driftSec * 1000);
        }
      },

      getCurrentTime() {
        if (videoStateRef.current.videoType === "youtube") {
          const p = ytPlayerRef.current;
          return p && typeof p.getCurrentTime === "function"
            ? p.getCurrentTime()
            : 0;
        }
        return html5Ref.current?.currentTime ?? 0;
      },

      getIsPlaying() {
        if (videoStateRef.current.videoType === "youtube") {
          const YTState = window.YT?.PlayerState;
          const p = ytPlayerRef.current;
          return p && typeof p.getPlayerState === "function"
            ? p.getPlayerState() === YTState?.PLAYING
            : false;
        }
        return html5Ref.current ? !html5Ref.current.paused : false;
      },

      getPlaybackRate() {
        if (videoStateRef.current.videoType === "youtube") {
          const p = ytPlayerRef.current;
          return p && typeof p.getPlaybackRate === "function"
            ? p.getPlaybackRate()
            : 1;
        }
        return html5Ref.current?.playbackRate ?? 1;
      },
    }));

    return (
      <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
        {videoState.videoType === "youtube" ? (
          <div ref={ytContainerRef} className="w-full h-full" />
        ) : videoState.videoType === "bilibili" ? (
          <>
            <iframe
              src={videoState.videoIdOrSrc}
              className="w-full h-full border-0"
              allowFullScreen
              sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts allow-popups"
              title="Bilibili Player"
            />
            <a
              href={videoState.videoUrl}
              target="_blank"
              rel="noreferrer"
              className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/75 hover:bg-black text-[11px] text-[#00A8FC] border border-white/10 backdrop-blur-sm transition"
            >
              Mở tab Bilibili ↗
            </a>
          </>
        ) : (
          <video
            ref={html5Ref}
            src={videoState.videoIdOrSrc}
            controls
            playsInline
            className="w-full h-full object-contain bg-black"
            onPlay={(e) => {
              hasPlayedOnceRef.current = true;
              if (isRemoteUpdateRef.current || !canControlRef.current) return;
              onLocalActionRef.current(
                "play",
                e.currentTarget.currentTime,
                e.currentTarget.playbackRate
              );
            }}
            onPause={(e) => {
              if (
                isRemoteUpdateRef.current ||
                !canControlRef.current ||
                !hasPlayedOnceRef.current ||
                Date.now() - videoLoadedAtRef.current < 2500 ||
                !videoStateRef.current.isPlaying
              ) {
                return;
              }
              onLocalActionRef.current(
                "pause",
                e.currentTarget.currentTime,
                e.currentTarget.playbackRate
              );
            }}
            onSeeked={(e) => {
              if (isRemoteUpdateRef.current || !canControlRef.current) return;
              onLocalActionRef.current(
                "seek",
                e.currentTarget.currentTime,
                e.currentTarget.playbackRate
              );
            }}
            onRateChange={(e) => {
              if (isRemoteUpdateRef.current || !canControlRef.current) return;
              onLocalActionRef.current(
                "rate",
                e.currentTarget.currentTime,
                e.currentTarget.playbackRate
              );
            }}
          />
        )}

        {!canControl && (
          <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/75 border border-white/10 text-[11px] text-[#F0B232] backdrop-blur-sm">
            Đã khóa tua & đổi video (Chỉ Host)
          </div>
        )}
      </div>
    );
  }
);

VideoPlayer.displayName = "VideoPlayer";
