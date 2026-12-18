import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Captions,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Snowflake,
  Sparkles,
  Video,
  VideoOff,
} from "lucide-react";
import { SantaStage, type CallStatus, type MagicBurst } from "./components/SantaStage";
import { SnowOverlay } from "./components/SnowOverlay";
import {
  computeRms,
  decodeBase64Pcm24kToFloat32,
  downsampleFloat32ToInt16Base64,
  playMagicSparkleFx,
  playRingtoneChime,
  playSleighBellsFx,
} from "./utils/audio";

interface VoiceOption {
  id: string;
  label: string;
  labelBn: string;
  description: string;
}

const NORTH_POLE_LOBBY_IMG = "/src/assets/images/north_pole_lobby_1797521188122.jpg";
const SANTA_WAVING_IMG = "/src/assets/images/santa_waving_portrait_1797521186672.jpg";

const QUICK_BANGLA_PROMPTS = [
  "হ্যালো সান্তা দাদু!",
  "আমাকে একটা গল্প বলো",
  "আমি একটা উপহার চাই",
  "তোমার বল্গা হরিণ কেমন আছে?",
];

const DEFAULT_VOICES: VoiceOption[] = [
  {
    id: "Charon",
    label: "Grandfather Santa",
    labelBn: "স্নেহময় সান্তা দাদু",
    description: "Warm, deep, gentle grandfatherly voice",
  },
  {
    id: "Orus",
    label: "Storyteller Santa",
    labelBn: "গল্পবলা সান্তা",
    description: "Calm, clear, friendly storytelling tone",
  },
  {
    id: "Fenrir",
    label: "Jolly Workshop Santa",
    labelBn: "হাসিখুশি সান্তা",
    description: "Lively, cheerful, energetic North Pole voice",
  },
];

export default function App() {
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [childName, setChildName] = useState<string>(() => {
    try {
      return localStorage.getItem("santa_child_name") || "";
    } catch {
      return "";
    }
  });
  const [childAge, setChildAge] = useState<string>(() => {
    try {
      return localStorage.getItem("santa_child_age") || "";
    } catch {
      return "";
    }
  });
  const [voices, setVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [selectedVoice, setSelectedVoice] = useState<string>("Charon");

  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);
  const [kidTranscript, setKidTranscript] = useState("");
  const [santaTranscript, setSantaTranscript] = useState("");
  const [santaSpeakingLevel, setSantaSpeakingLevel] = useState(0);
  const [kidSpeakingLevel, setKidSpeakingLevel] = useState(0);
  const [activeMagic, setActiveMagic] = useState<MagicBurst | null>(null);
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [textInput, setTextInput] = useState("");

  // Mutable refs for real-time audio/video callbacks (prevent stale closures)
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const videoIntervalRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const magicTimeoutRef = useRef<number | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  const isCameraOnRef = useRef(isCameraOn);
  isCameraOnRef.current = isCameraOn;

  // Fetch curated Santa voices from server
  useEffect(() => {
    let active = true;
    fetch("/api/voices")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { voices?: VoiceOption[] } | null) => {
        if (active && data?.voices && data.voices.length > 0) {
          setVoices(data.voices);
          setSelectedVoice((prev) =>
            data.voices!.some((v) => v.id === prev) ? prev : data.voices![0].id
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Persist kid's name & age locally for convenience
  useEffect(() => {
    try {
      localStorage.setItem("santa_child_name", childName);
      localStorage.setItem("santa_child_age", childAge);
    } catch {
      // ignore storage failures
    }
  }, [childName, childAge]);

  const triggerLocalMagic = useCallback(
    (effect: "snow" | "bells" | "star" | "gift", captionBn: string) => {
      if (magicTimeoutRef.current) {
        window.clearTimeout(magicTimeoutRef.current);
      }
      if (effect === "bells") {
        playSleighBellsFx();
      } else {
        playMagicSparkleFx();
      }
      setActiveMagic({
        id: Date.now(),
        effect,
        captionBn,
      });
      magicTimeoutRef.current = window.setTimeout(() => {
        setActiveMagic(null);
      }, 3400);
    },
    []
  );

  const stopAllPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const endCall = useCallback(() => {
    if (videoIntervalRef.current) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (durationIntervalRef.current) {
      window.clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
    if (animFrameRef.current) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (magicTimeoutRef.current) {
      window.clearTimeout(magicTimeoutRef.current);
      magicTimeoutRef.current = null;
    }

    stopAllPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
    analyserRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setSantaSpeakingLevel(0);
    setKidSpeakingLevel(0);
    setActiveMagic(null);
    setCallStatus("idle");
  }, [stopAllPlayback]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      endCall();
    };
  }, [endCall]);

  // Attach MediaStream to self-view video whenever stage mounts
  useEffect(() => {
    if (callStatus !== "idle" && localVideoRef.current && mediaStreamRef.current) {
      localVideoRef.current.srcObject = mediaStreamRef.current;
    }
  }, [callStatus, isCameraOn]);

  const startCall = useCallback(async () => {
    setErrorMsg(null);
    setKidTranscript("");
    setSantaTranscript("");
    setCallDurationSec(0);
    setIsMuted(false);
    isMutedRef.current = false;

    let stream: MediaStream;
    let hasVideoTrack = true;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
    } catch {
      // Fallback to audio-only if camera is unavailable or denied
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        hasVideoTrack = false;
      } catch {
        setErrorMsg(
          "মাইক্রোফোন ব্যবহারের অনুমতি প্রয়োজন! অনুগ্রহ করে ব্রাউজারের Microphone permission Allow করো। (Microphone permission is required to talk to Santa.)"
        );
        return;
      }
    }

    mediaStreamRef.current = stream;
    setIsCameraOn(hasVideoTrack);
    isCameraOnRef.current = hasVideoTrack;
    setCallStatus("ringing");
    playRingtoneChime();

    // Initialize 24kHz output audio context immediately inside user click gesture
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const outputCtx = new AudioCtx({ sampleRate: 24000 });
    if (outputCtx.state === "suspended") {
      await outputCtx.resume().catch(() => {});
    }
    const analyser = outputCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.connect(outputCtx.destination);
    outputAudioCtxRef.current = outputCtx;
    analyserRef.current = analyser;
    nextStartTimeRef.current = 0;

    // Output audio RMS meter loop for Santa speaking animations
    const meterData = new Float32Array(analyser.fftSize);
    const updateMeter = () => {
      if (analyserRef.current) {
        analyserRef.current.getFloatTimeDomainData(meterData);
        const rms = computeRms(meterData);
        setSantaSpeakingLevel(rms);
      }
      animFrameRef.current = window.requestAnimationFrame(updateMeter);
    };
    animFrameRef.current = window.requestAnimationFrame(updateMeter);

    // Initialize 16kHz input audio context for mic capture
    const inputCtx = new AudioCtx({ sampleRate: 16000 });
    if (inputCtx.state === "suspended") {
      await inputCtx.resume().catch(() => {});
    }
    inputAudioCtxRef.current = inputCtx;

    const source = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(inputCtx.destination);
    processorRef.current = processor;

    // Open WebSocket to Express + Gemini Live bridge
    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({
      childName: childName.trim(),
      childAge: childAge.trim(),
      voice: selectedVoice,
    });
    const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/santa-call?${params.toString()}`);
    wsRef.current = ws;

    processor.onaudioprocess = (event) => {
      if (isMutedRef.current) {
        setKidSpeakingLevel(0);
        return;
      }
      const channelData = event.inputBuffer.getChannelData(0);
      const rms = computeRms(channelData);
      setKidSpeakingLevel(rms);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const base64Pcm = downsampleFloat32ToInt16Base64(
          channelData,
          inputCtx.sampleRate,
          16000
        );
        wsRef.current.send(JSON.stringify({ type: "audio", data: base64Pcm }));
      }
    };

    ws.onmessage = (event) => {
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        effect?: "snow" | "bells" | "star" | "gift";
        captionBn?: string;
        message?: string;
      };
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "connected") {
        setCallStatus("connected");
        durationIntervalRef.current = window.setInterval(() => {
          setCallDurationSec((prev) => prev + 1);
        }, 1000);

        // Start 1 FPS JPEG webcam frame stream when camera is on
        if (!captureCanvasRef.current) {
          captureCanvasRef.current = document.createElement("canvas");
          captureCanvasRef.current.width = 320;
          captureCanvasRef.current.height = 240;
        }
        videoIntervalRef.current = window.setInterval(() => {
          if (
            !isCameraOnRef.current ||
            !localVideoRef.current ||
            !wsRef.current ||
            wsRef.current.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          const videoEl = localVideoRef.current;
          if (videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

          const canvas = captureCanvasRef.current!;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
          const base64Jpeg = dataUrl.split(",")[1];
          if (base64Jpeg) {
            wsRef.current.send(JSON.stringify({ type: "video", data: base64Jpeg }));
          }
        }, 1000);
      } else if (msg.type === "audio" && msg.data && outputAudioCtxRef.current && analyserRef.current) {
        const outCtx = outputAudioCtxRef.current;
        if (outCtx.state === "suspended") {
          outCtx.resume().catch(() => {});
        }
        const float32 = decodeBase64Pcm24kToFloat32(msg.data);
        if (float32.length === 0) return;
        const audioBuffer = outCtx.createBuffer(1, float32.length, 24000);
        audioBuffer.copyToChannel(new Float32Array(float32), 0);

        const srcNode = outCtx.createBufferSource();
        srcNode.buffer = audioBuffer;
        srcNode.connect(analyserRef.current);

        const startAt = Math.max(outCtx.currentTime, nextStartTimeRef.current);
        srcNode.start(startAt);
        nextStartTimeRef.current = startAt + audioBuffer.duration;

        activeSourcesRef.current.add(srcNode);
        srcNode.onended = () => {
          activeSourcesRef.current.delete(srcNode);
        };
      } else if (msg.type === "interrupted") {
        stopAllPlayback();
      } else if (msg.type === "inputTranscript" && msg.text) {
        setKidTranscript((prev) => {
          const combined = `${prev} ${msg.text}`.trim();
          return combined.slice(-180);
        });
      } else if (msg.type === "outputTranscript" && msg.text) {
        setSantaTranscript((prev) => {
          const combined = `${prev} ${msg.text}`.trim();
          return combined.slice(-240);
        });
      } else if (msg.type === "turnComplete") {
        // Keep latest spoken line fresh on next turn
        setKidTranscript((prev) => prev.slice(-120));
      } else if (msg.type === "magic" && msg.effect) {
        triggerLocalMagic(msg.effect, msg.captionBn || "উত্তর মেরুর জাদু!");
      } else if (msg.type === "error") {
        setErrorMsg(
          msg.message ||
            "সান্তার উত্তর মেরু সংযোগে একটু সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করো।"
        );
        endCall();
      } else if (msg.type === "sessionClosed") {
        endCall();
      }
    };

    ws.onerror = () => {
      setErrorMsg("সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করো।");
      endCall();
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        endCall();
      }
    };
  }, [childName, childAge, selectedVoice, stopAllPlayback, triggerLocalMagic, endCall]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  const toggleCamera = async () => {
    if (!mediaStreamRef.current) return;
    const videoTracks = mediaStreamRef.current.getVideoTracks();

    if (videoTracks.length === 0) {
      // Request camera lazily if audio-only fallback was used initially
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (newTrack) {
          mediaStreamRef.current.addTrack(newTrack);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = mediaStreamRef.current;
          }
          setIsCameraOn(true);
          isCameraOnRef.current = true;
        }
      } catch {
        setErrorMsg("ক্যামেরা চালু করা যায়নি। অনুগ্রহ করে Camera permission চেক করো।");
      }
      return;
    }

    const next = !isCameraOn;
    videoTracks.forEach((t) => {
      t.enabled = next;
    });
    setIsCameraOn(next);
    isCameraOnRef.current = next;
  };

  const sendBanglaPrompt = (phrase: string) => {
    const trimmed = phrase.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setKidTranscript(trimmed);
    setSantaTranscript("");
    wsRef.current.send(JSON.stringify({ type: "text", text: trimmed }));
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    sendBanglaPrompt(textInput);
    setTextInput("");
  };

  const triggerMagicFromKid = (effect: "snow" | "bells") => {
    const label = effect === "snow" ? "তুষারপাত শুরু হয়েছে!" : "সান্তার ঘণ্টা বেজেছে!";
    triggerLocalMagic(effect, label);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "magic_button", effect }));
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#091316] text-slate-100">
      {/* Top Bar Contract: Brand — Center Info — Primary Action */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#091316]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              if (callStatus !== "idle") endCall();
            }}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Santa Call
          </a>

          <nav
            aria-label="Call information"
            className="hidden md:flex items-center gap-6 text-sm text-slate-300"
          >
            <span className="whitespace-nowrap shrink-0">সান্তা দাদুর বাংলা ভিডিও কল</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="whitespace-nowrap shrink-0">North Pole Live</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="whitespace-nowrap shrink-0">Kid-Safe Bengali Voice</span>
          </nav>

          <div className="flex items-center shrink-0">
            {callStatus === "idle" ? (
              <button
                type="button"
                onClick={startCall}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D93829] hover:bg-[#c12f21] active:scale-[0.98] text-white text-sm font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-2 shadow-lg shadow-[#D93829]/25 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>সান্তাকে কল করো</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={endCall}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white text-sm font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>কল শেষ করো</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Error Notice */}
      {errorMsg && (
        <div
          role="alert"
          className="max-w-4xl mx-auto mt-4 px-4 w-full"
        >
          <div className="rounded-2xl bg-rose-950/70 border border-rose-500/40 px-5 py-3.5 flex items-center justify-between gap-4 text-sm text-rose-100">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="px-3 py-1.5 rounded-lg bg-rose-900/80 hover:bg-rose-800 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              ঠিক আছে
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {callStatus === "idle" ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Column: Kid Setup & Primary Call CTA */}
            <section className="lg:col-span-5 flex flex-col justify-between gap-6 bg-[#102025] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-xl">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300 font-medium">
                  <span>বাংলা ভয়েস কল</span>
                  <span aria-hidden="true" className="text-slate-500">
                    ·
                  </span>
                  <span>লাইভ ভিডিও</span>
                  <span aria-hidden="true" className="text-slate-500">
                    ·
                  </span>
                  <span>বাচ্চাদের জন্য তৈরি</span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.6rem] font-bold text-white leading-[1.15]">
                  সান্তা দাদুর সাথে বাংলায় কথা বলো!
                </h1>

                <p className="text-slate-300 text-base leading-relaxed">
                  ভিডিও কল শুরু করে তোমার বাচ্চা বাংলায় যা বলবে, সান্তা দাদু তা মন দিয়ে শুনবেন,
                  ক্যামেরায় দেখে হাসবেন আর মিষ্টি বাংলায় উত্তর দেবেন।
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="child-name"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      বাচ্চার নাম (ঐচ্ছিক)
                    </label>
                    <input
                      id="child-name"
                      type="text"
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      placeholder="যেমন: আয়ান বা মায়া"
                      maxLength={40}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#091316] border border-white/15 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="child-age"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      বয়স (ঐচ্ছিক)
                    </label>
                    <input
                      id="child-age"
                      type="text"
                      value={childAge}
                      onChange={(e) => setChildAge(e.target.value)}
                      placeholder="যেমন: ৬"
                      maxLength={10}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#091316] border border-white/15 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-300 mb-2">
                    সান্তা দাদুর কণ্ঠ বেছে নাও
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {voices.slice(0, 4).map((voice) => {
                      const active = selectedVoice === voice.id;
                      return (
                        <button
                          key={voice.id}
                          type="button"
                          onClick={() => setSelectedVoice(voice.id)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl text-left transition-colors border cursor-pointer ${
                            active
                              ? "bg-amber-500/15 border-amber-400/70 text-amber-100"
                              : "bg-[#091316]/70 border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">
                            {voice.labelBn}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {voice.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={startCall}
                  className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-[#D93829] hover:bg-[#c12f21] active:scale-[0.99] text-white text-base font-semibold transition-all flex items-center justify-center gap-3 shadow-xl shadow-[#D93829]/30 cursor-pointer"
                >
                  <Video className="w-5 h-5" />
                  <span>ভিডিও কল শুরু করো · Call Santa</span>
                </button>
                <p className="text-center text-xs text-slate-400">
                  কল শুরু করলে ক্যামেরা ও মাইক্রোফোনের অনুমতি চাওয়া হবে
                </p>
              </div>
            </section>

            {/* Right Column: North Pole Cottage & Santa Preview */}
            <section className="lg:col-span-7 relative rounded-3xl overflow-hidden border border-white/10 bg-[#102025] min-h-[380px] lg:min-h-[520px] flex flex-col justify-end shadow-2xl">
              <img
                src={NORTH_POLE_LOBBY_IMG}
                alt="Snow-covered cozy North Pole cottage glowing warmly at twilight"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <SnowOverlay intensity="gentle" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#091316] via-[#091316]/35 to-transparent" />

              <div className="relative z-20 p-6 sm:p-8 flex flex-col gap-5">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-amber-300/60 shadow-lg shrink-0">
                    <img
                      src={SANTA_WAVING_IMG}
                      alt="Santa Claus waving hello"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">
                      “হো হো হো! আমি তোমার কথা শুনতে অপেক্ষা করছি!”
                    </h2>
                    <p className="text-xs sm:text-sm text-amber-200/90 mt-1">
                      উত্তর মেরু থেকে সরাসরি বাংলা ভিডিও কল
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/15">
                  <p className="text-xs font-medium text-slate-300 mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>বাচ্চারা কল করে এগুলো বলতে পারে:</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm text-slate-100">
                    <div className="px-3.5 py-2 rounded-xl bg-black/45 backdrop-blur-sm border border-white/10">
                      “হ্যালো সান্তা দাদু, কেমন আছো?”
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-black/45 backdrop-blur-sm border border-white/10">
                      “আমাকে একটা মজার গল্প বলো না!”
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-black/45 backdrop-blur-sm border border-white/10">
                      “আমি এবার খুব ভালো কাজ করেছি!”
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-black/45 backdrop-blur-sm border border-white/10">
                      “উত্তর মেরুতে কি বরফ পড়ছে?”
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 flex flex-col gap-3.5">
          {/* Live Santa Video Stage */}
          <div className="flex-1 flex flex-col min-h-[400px] sm:min-h-[500px]">
            <SantaStage
              callStatus={callStatus}
              santaSpeakingLevel={santaSpeakingLevel}
              kidSpeakingLevel={kidSpeakingLevel}
              isMuted={isMuted}
              isCameraOn={isCameraOn}
              showCaptions={showCaptions}
              kidTranscript={kidTranscript}
              santaTranscript={santaTranscript}
              activeMagic={activeMagic}
              callDurationSec={callDurationSec}
              localVideoRef={localVideoRef}
              childName={childName.trim()}
            />
          </div>

          {/* Bottom Call Control Dock */}
          <section
            aria-label="Video call controls"
            className="rounded-2xl bg-[#102025] border border-white/10 p-3 sm:p-4 space-y-3"
          >
            {/* Quick Bengali Starters & Optional Bangla Text Box */}
            {callStatus === "connected" && (
              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
                  {QUICK_BANGLA_PROMPTS.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => sendBanglaPrompt(phrase)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#091316] hover:bg-amber-500/15 border border-white/10 hover:border-amber-400/50 text-xs sm:text-sm text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={handleTextSubmit}
                  className="flex items-center gap-2 lg:ml-auto lg:w-72 shrink-0"
                >
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="বাংলায় লিখে পাঠাও..."
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#091316] border border-white/15 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    aria-label="Send Bangla message"
                    className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {/* Primary Media & Magic Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isMuted
                      ? "bg-rose-500/20 border border-rose-400/50 text-rose-200"
                      : "bg-[#172c33] hover:bg-[#1e3942] border border-white/10 text-white"
                  }`}
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isMuted ? "মাইক মিউট" : "মাইক চালু"}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    !isCameraOn
                      ? "bg-slate-800 border border-white/15 text-slate-300"
                      : "bg-[#172c33] hover:bg-[#1e3942] border border-white/10 text-white"
                  }`}
                >
                  {isCameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  <span>{isCameraOn ? "ক্যামেরা চালু" : "ক্যামেরা বন্ধ"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCaptions((prev) => !prev)}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    showCaptions
                      ? "bg-amber-500/15 border border-amber-400/50 text-amber-200"
                      : "bg-[#172c33] hover:bg-[#1e3942] border border-white/10 text-slate-300"
                  }`}
                >
                  <Captions className="w-4 h-4" />
                  <span>ক্যাপশন</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {callStatus === "connected" && (
                  <>
                    <button
                      type="button"
                      onClick={() => triggerMagicFromKid("snow")}
                      className="min-h-[48px] px-4 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Snowflake className="w-4 h-4" />
                      <span>তুষারপাত</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerMagicFromKid("bells")}
                      className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Bell className="w-4 h-4" />
                      <span>ঘণ্টা বাজাও</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={endCall}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#D93829] hover:bg-[#c12f21] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-lg shadow-[#D93829]/25"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>কল কাটো</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
