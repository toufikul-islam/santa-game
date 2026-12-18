import React from "react";
import { Bell, Gift, MicOff, Sparkles, Snowflake, Star, VideoOff } from "lucide-react";
import { SnowOverlay } from "./SnowOverlay";

export type CallStatus = "idle" | "ringing" | "connected";

export interface MagicBurst {
  id: number;
  effect: "snow" | "bells" | "star" | "gift";
  captionBn: string;
}

interface SantaStageProps {
  callStatus: CallStatus;
  santaSpeakingLevel: number;
  kidSpeakingLevel: number;
  isMuted: boolean;
  isCameraOn: boolean;
  showCaptions: boolean;
  kidTranscript: string;
  santaTranscript: string;
  activeMagic: MagicBurst | null;
  callDurationSec: number;
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  childName: string;
}

const SANTA_WORKSHOP_IMG = "/src/assets/images/santa_workshop_call_1797521186517.jpg";
const SANTA_WAVING_IMG = "/src/assets/images/santa_waving_portrait_1797521186672.jpg";

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const SantaStage: React.FC<SantaStageProps> = ({
  callStatus,
  santaSpeakingLevel,
  kidSpeakingLevel,
  isMuted,
  isCameraOn,
  showCaptions,
  kidTranscript,
  santaTranscript,
  activeMagic,
  callDurationSec,
  localVideoRef,
  childName,
}) => {
  const isSpeaking = santaSpeakingLevel > 0.04;
  const speakScale = 1.01 + Math.min(0.035, santaSpeakingLevel * 0.14);
  const glowOpacity = Math.min(0.85, 0.2 + santaSpeakingLevel * 2.4);

  return (
    <div className="relative w-full h-full min-h-[360px] rounded-3xl overflow-hidden bg-[#0e1b1f] border border-white/10 shadow-2xl">
      {/* Main Santa Video Feed */}
      {callStatus === "ringing" ? (
        <div className="relative w-full h-full flex items-center justify-center bg-[#0c171b]">
          <img
            src={SANTA_WAVING_IMG}
            alt="Santa Claus waving warmly from the North Pole"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-55 scale-105 transition-transform duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#091316] via-[#091316]/45 to-[#091316]/60" />
          <div className="relative z-20 flex flex-col items-center text-center px-6 max-w-md">
            <div className="w-28 h-28 rounded-full overflow-hidden border-2 border-amber-400/70 shadow-xl mb-5">
              <img
                src={SANTA_WAVING_IMG}
                alt="Santa portrait"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white mb-2">
              উত্তর মেরুতে কল হচ্ছে...
            </h2>
            <p className="text-slate-200 text-base">
              সান্তা দাদু এখনই ভিডিও কলে আসছেন!
            </p>
            <p className="text-slate-400 text-xs mt-1">
              Connecting live video and Bangla voice...
            </p>
          </div>
        </div>
      ) : (
        <div className="relative w-full h-full overflow-hidden bg-[#0c171b]">
          <img
            src={SANTA_WORKSHOP_IMG}
            alt="Santa Claus smiling on a live video call from his North Pole workshop"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center transition-transform duration-150 will-change-transform animate-santa-breath"
            style={{
              transform: isSpeaking ? `scale(${speakScale.toFixed(3)})` : undefined,
            }}
          />

          {/* Cozy fireplace warmth ambient shimmer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-fire-glow"
            style={{
              background:
                "radial-gradient(circle at 22% 55%, rgba(245, 158, 11, 0.22), transparent 45%), radial-gradient(circle at 75% 35%, rgba(251, 191, 36, 0.14), transparent 42%)",
            }}
          />

          {/* Audio-reactive warm speaking aura around Santa */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-150"
            style={{
              opacity: glowOpacity,
              boxShadow: "inset 0 0 60px rgba(245, 158, 11, 0.35)",
            }}
          />
        </div>
      )}

      {/* Snowfall Layer */}
      <SnowOverlay intensity={activeMagic?.effect === "snow" ? "blizzard" : "gentle"} />

      {/* Top Call Metadata Bar (unboxed, clean, high contrast scrim) */}
      <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-4 sm:px-6 py-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
        <div className="flex items-center gap-3">
          {callStatus === "connected" && (
            <span
              className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0"
              aria-label="Live connection active"
            />
          )}
          <div className="flex flex-wrap items-center gap-x-2 text-xs sm:text-sm text-slate-100">
            <span className="font-semibold">সান্তা দাদু · North Pole</span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="text-amber-300">
              {callStatus === "connected"
                ? isSpeaking
                  ? "সান্তা কথা বলছেন..."
                  : "সান্তা শুনছেন (বাংলায় বলো)"
                : "কল রিং হচ্ছে..."}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs sm:text-sm text-slate-200 font-mono tabular-nums">
          {callStatus === "connected" && <span>{formatDuration(callDurationSec)}</span>}
        </div>
      </div>

      {/* Santa Speaking Soundbar Indicator (subtle, functional feedback) */}
      {callStatus === "connected" && (
        <div
          aria-hidden="true"
          className="absolute top-14 left-4 sm:left-6 z-20 flex items-end gap-1 h-5"
        >
          {[0.4, 0.8, 1, 0.7, 0.45].map((mult, idx) => {
            const barH = Math.max(4, Math.min(20, 4 + santaSpeakingLevel * 75 * mult));
            return (
              <span
                key={idx}
                className="w-1 rounded-full bg-amber-300/90 transition-all duration-75"
                style={{ height: `${barH}px` }}
              />
            );
          })}
        </div>
      )}

      {/* Magical Celebration Overlay */}
      {activeMagic && (
        <div
          key={activeMagic.id}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
        >
          <div className="animate-magic-float flex flex-col items-center gap-2 px-6 py-4 rounded-2xl bg-black/65 backdrop-blur-md border border-amber-300/40 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-amber-400/20 flex items-center justify-center text-amber-300">
              {activeMagic.effect === "snow" && <Snowflake className="w-7 h-7" />}
              {activeMagic.effect === "bells" && <Bell className="w-7 h-7" />}
              {activeMagic.effect === "star" && <Star className="w-7 h-7 fill-amber-300" />}
              {activeMagic.effect === "gift" && <Gift className="w-7 h-7" />}
            </div>
            <p className="text-lg sm:text-xl font-semibold text-amber-200">
              {activeMagic.captionBn}
            </p>
          </div>
        </div>
      )}

      {/* Kid Self-View Picture-in-Picture (PiP) */}
      <div
        className="absolute top-16 right-4 sm:top-auto sm:bottom-24 sm:right-6 z-20 w-28 h-36 sm:w-44 sm:h-32 rounded-2xl overflow-hidden bg-[#132227] border-2 shadow-xl transition-colors duration-150"
        style={{
          borderColor:
            kidSpeakingLevel > 0.03 && !isMuted
              ? "rgba(52, 211, 153, 0.9)"
              : "rgba(255, 255, 255, 0.22)",
        }}
      >
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover scale-x-[-1] ${isCameraOn ? "block" : "hidden"}`}
        />
        {!isCameraOn && (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-300 px-2 text-center bg-gradient-to-br from-[#162930] to-[#0f1d22]">
            <VideoOff className="w-5 h-5 text-slate-400" />
            <span className="text-[11px] font-medium truncate max-w-full">
              {childName || "তুমি (ক্যামেরা বন্ধ)"}
            </span>
          </div>
        )}

        <div className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between text-[11px] text-white">
          <span className="truncate font-medium">{childName || "তুমি"}</span>
          {isMuted && <MicOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
        </div>
      </div>

      {/* Live Bengali Captions Bar */}
      {showCaptions && callStatus === "connected" && (
        <div className="absolute bottom-0 inset-x-0 z-20 px-4 sm:px-8 pt-12 pb-4 sm:pb-5 bg-gradient-to-t from-black/90 via-black/65 to-transparent">
          <div className="max-w-3xl mx-auto space-y-1.5 text-center sm:text-left">
            {kidTranscript && (
              <p className="text-xs sm:text-sm text-emerald-200 leading-relaxed">
                <span className="font-semibold text-emerald-300">
                  {childName || "তুমি"}:
                </span>{" "}
                {kidTranscript}
              </p>
            )}
            {santaTranscript ? (
              <p className="text-sm sm:text-lg font-medium text-white leading-relaxed">
                <span className="font-semibold text-amber-300">সান্তা দাদু:</span>{" "}
                {santaTranscript}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-slate-300 flex items-center justify-center sm:justify-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span>বাংলায় কথা বলো — সান্তা দাদু মন দিয়ে শুনছেন!</span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
