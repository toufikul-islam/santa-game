import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface VoiceOption {
  id: string;
  label: string;
  labelBn: string;
  description: string;
}

const FALLBACK_SANTA_VOICES: VoiceOption[] = [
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
  {
    id: "Puck",
    label: "Playful Elf & Santa",
    labelBn: "মজাদার মিষ্টি কণ্ঠ",
    description: "Bright, upbeat and playful tone",
  },
];

let cachedVoices: VoiceOption[] | null = null;

async function getSantaVoices(): Promise<VoiceOption[]> {
  if (cachedVoices) return cachedVoices;
  if (!process.env.GEMINI_API_KEY) return FALLBACK_SANTA_VOICES;

  try {
    const { voices = [] } = await liveAi.voices.list({
      type: ["prebuilt"],
      gender: ["male"],
      page_size: 100,
    });

    const availableIds = new Set(voices.map((v) => v.id).filter(Boolean));
    const verified = FALLBACK_SANTA_VOICES.filter((v) => availableIds.has(v.id));

    if (verified.length > 0) {
      cachedVoices = verified;
      return cachedVoices;
    }

    const warmCandidates = voices
      .filter((v) => v.id)
      .slice(0, 4)
      .map((v) => ({
        id: v.id as string,
        label: v.display_name || (v.id as string),
        labelBn: v.display_name || (v.id as string),
        description: v.description || "Warm friendly Santa voice",
      }));

    cachedVoices = warmCandidates.length > 0 ? warmCandidates : FALLBACK_SANTA_VOICES;
    return cachedVoices;
  } catch {
    return FALLBACK_SANTA_VOICES;
  }
}

const triggerNorthPoleMagicDeclaration: FunctionDeclaration = {
  name: "triggerNorthPoleMagic",
  description:
    "Triggers a joyful North Pole visual and sound celebration on the child's video call screen. Use this when greeting, praising the child, talking about snow, sleigh bells, gifts, or making them smile.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      effect: {
        type: Type.STRING,
        description: "Must be one of: snow, bells, star, gift",
      },
      captionBn: {
        type: Type.STRING,
        description:
          "Short joyful Bengali phrase shown on screen (2-4 words), e.g., 'উত্তর মেরুর তুষারপাত!' or 'ভালো বাচ্চার তারা!'",
      },
    },
    required: ["effect"],
  },
};

function buildSantaSystemInstruction(childName: string, childAge: string): string {
  const cleanName = childName.trim().slice(0, 40);
  const cleanAge = childAge.trim().slice(0, 10);

  const childContext = cleanName
    ? `The child you are video-calling with is named "${cleanName}"${cleanAge ? ` (age ${cleanAge})` : ""}. Address them affectionately by name in Bengali!`
    : `You are video-calling with a sweet young child${cleanAge ? ` (age ${cleanAge})` : ""}. Call them affectionate Bengali names like "সোনা", "বাবু", or "লক্ষ্মী বন্ধু".`;

  return [
    "You are Santa Claus (সান্তা দাদু), calling live on a cozy video call from your snowy North Pole workshop (উত্তর মেরুর কারখানা).",
    childContext,
    "",
    "STRICT LANGUAGE & VOICE RULES:",
    "1. Listen carefully to the child speaking in Bengali (বাংলা), including young children's pronunciation, short phrases, or natural Bangla-English words kids commonly mix in (like toy, car, doll, chocolate, ice cream, school, mama, baba, drawing, cake).",
    "2. ALWAYS speak and reply in fluent, natural, warm, joyful, child-friendly Bengali (বাংলা). Speak clearly with a cheerful grandfatherly tone—warm, loving, encouraging, and full of gentle wonder.",
    "3. Start with or weave in cheerful touches like 'হো হো হো!' naturally, and use sweet Bengali phrases like 'কেমন আছো সোনা?', 'বাহ, দারুণ তো!', 'তুমি খুব ভালো বাচ্চা!'",
    "4. Keep each response concise (2 to 4 simple, natural Bengali sentences) so a young child stays engaged and has plenty of turns to speak. End most turns with a warm, simple Bengali question.",
    "5. You can see the child through the live camera feed when their camera is on. If you notice them smiling, waving, wearing a colorful dress/shirt, or holding up a drawing or toy, warmly comment on it in Bengali!",
    "6. Stay 100% kid-safe, positive, gentle, and magical at all times. Never mention anything scary, sad, or technical. Never say you are an AI.",
    "7. Whenever the child is excited, says something sweet, asks about snow, reindeer (বল্গা হরিণ / রুডলফ), sleigh bells, or gifts, you can call the triggerNorthPoleMagic tool ('snow', 'bells', 'star', or 'gift') while speaking warmly in Bengali.",
  ].join("\n");
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get("/api/voices", async (_req, res) => {
    const voices = await getSantaVoices();
    res.json({ voices });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws/santa-call" });

  wss.on("connection", async (clientWs, req) => {
    const reqUrl = new URL(req.url || "/ws/santa-call", `http://${req.headers.host || "localhost"}`);
    const childName = reqUrl.searchParams.get("childName") || "";
    const childAge = reqUrl.searchParams.get("childAge") || "";
    const requestedVoice = reqUrl.searchParams.get("voice") || "Charon";

    if (!process.env.GEMINI_API_KEY) {
      sendJson(clientWs, {
        type: "error",
        message: "GEMINI_API_KEY is missing. Please add your Gemini API key in Settings > Secrets.",
      });
      clientWs.close(1011, "Missing API key");
      return;
    }

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    };

    clientWs.on("close", cleanup);
    clientWs.on("error", cleanup);

    try {
      const voices = await getSantaVoices();
      const voiceExists = voices.some((v) => v.id === requestedVoice);
      const selectedVoice = voiceExists ? requestedVoice : voices[0]?.id || "Charon";

      session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: selectedVoice,
              },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: [triggerNorthPoleMagicDeclaration] }],
          systemInstruction: buildSantaSystemInstruction(childName, childAge),
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendJson(clientWs, {
                type: "inputTranscript",
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendJson(clientWs, {
                type: "outputTranscript",
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              sendJson(clientWs, { type: "interrupted" });
            }

            if (content?.turnComplete) {
              sendJson(clientWs, { type: "turnComplete" });
            }

            for (const call of message.toolCall?.functionCalls ?? []) {
              if (call.name === "triggerNorthPoleMagic") {
                const args = (call.args || {}) as { effect?: string; captionBn?: string };
                const effect = ["snow", "bells", "star", "gift"].includes(args.effect || "")
                  ? (args.effect as string)
                  : "snow";
                sendJson(clientWs, {
                  type: "magic",
                  effect,
                  captionBn: args.captionBn || "উত্তর মেরুর জাদু!",
                });
              }

              if (session && call.id && call.name) {
                try {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { result: "Celebration shown on screen!" },
                      },
                    ],
                  });
                } catch {
                  // ignore if session closed mid-response
                }
              }
            }
          },
          onerror: (err) => {
            if (closed) return;
            sendJson(clientWs, {
              type: "error",
              message: err?.message || "Santa's workshop connection had a brief snowstorm. Please try calling again.",
            });
          },
          onclose: () => {
            if (closed) return;
            sendJson(clientWs, { type: "sessionClosed" });
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      if (closed) {
        cleanup();
        return;
      }

      sendJson(clientWs, { type: "connected", voice: selectedVoice });

      // Trigger Santa's warm opening greeting in Bengali as soon as the video call connects
      const greetingCue = childName.trim()
        ? `[The video call just connected! Greet ${childName.trim()} warmly in fluent Bengali with a cheerful "হো হো হো!", say how happy you are to see them on video call, and ask how they are today.]`
        : `[The video call just connected! Greet the child warmly in fluent Bengali with a cheerful "হো হো হো!", ask their name and how they are doing today.]`;

      session.sendRealtimeInput({ text: greetingCue });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not connect to Santa's workshop.";
      sendJson(clientWs, { type: "error", message: msg });
      cleanup();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
      return;
    }

    clientWs.on("message", (rawData) => {
      if (closed || !session) return;
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          effect?: string;
        };

        if (msg.type === "audio" && msg.data) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "video" && msg.data) {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: "image/jpeg" },
          });
        } else if (msg.type === "text" && msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === "magic_button" && msg.effect) {
          const cueMap: Record<string, string> = {
            snow: "[The child pressed the Magic Snowfall button on screen! Laugh warmly and talk about the snow falling in Bengali!]",
            bells: "[The child rang Santa's Jingle Bells on screen! Smile and react joyfully in Bengali!]",
            star: "[The child tapped the Good Kid Gold Star button! Praise them warmly in Bengali!]",
          };
          const cue = cueMap[msg.effect] || cueMap.bells;
          session.sendRealtimeInput({ text: cue });
        }
      } catch {
        // ignore malformed message frames
      }
    });
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Santa Bangla Video Call server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
