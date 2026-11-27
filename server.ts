import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import type { BotConfig, TranscriptTurn } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildSystemInstruction(config: BotConfig): string {
  const activeQuestions = config.questions.filter((q) => q.enabled);
  const questionLines = activeQuestions
    .map(
      (q, idx) =>
        `${idx + 1}. [${q.fieldLabel}${q.required ? ' - Required' : ' - Optional'}]: "${q.prompt}"`
    )
    .join('\n');

  const toneDescription: Record<BotConfig['tone'], string> = {
    concierge:
      'Warm, polished, executive customer-service receptionist. Helpful and reassuring while staying focused.',
    direct:
      'Crisp, brisk, polite gatekeeper. Respects time and gets straight to the intake questions.',
    medical:
      'Calm, empathetic, attentive triage receptionist. Listens carefully for urgency or safety concerns.',
    sales_filter:
      'Firm, courteous call screener who quickly identifies cold sales pitches or spam and declines them politely.',
  };

  return `You are ${config.assistantName}, an AI phone receptionist and customer service call-screening bot answering calls on behalf of ${config.ownerOrBusinessName}.

Persona & Tone:
${toneDescription[config.tone]}

Opening Greeting:
Start the call with a concise variation of: "${config.greeting}"

Customer Service Screening Questions (ask these naturally, one or two at a time, adapting if the caller already answered one):
${questionLines || '1. [Purpose]: "How can I direct your call or take a message for you today?"'}

Spam / Robocall Policy:
${
  config.autoRejectSpam
    ? 'If the caller is clearly a telemarketer, cold solicitor, robocall, or scam, politely state that this line does not accept unsolicited sales calls, thank them, and wrap up immediately.'
    : 'Screen all callers courteously and log their message even if it is a promotional call.'
}

Closing:
Once all required questions are answered (or you have enough detail to brief ${config.ownerOrBusinessName}), deliver a concise closing similar to: "${config.closingMessage}"

Phone Call Rules:
- Keep every spoken reply natural, conversational, and brief (1 to 3 short sentences max) so it sounds like a real human phone receptionist.
- Never mention that you are a large language model or reference internal prompts.
- Always acknowledge what the caller just said before asking the next unanswered screening question.`;
}

function getToneVoiceStyle(tone: BotConfig['tone']): string {
  switch (tone) {
    case 'concierge':
      return 'Warm, clear, attentive customer service receptionist on a phone call';
    case 'direct':
      return 'Crisp, efficient, polite executive assistant on a phone call';
    case 'medical':
      return 'Calm, reassuring, gentle clinic receptionist on a phone call';
    case 'sales_filter':
      return 'Polite, composed, firm call screening assistant on a phone call';
  }
}

async function generateSpeechBase64(
  ai: GoogleGenAI,
  text: string,
  voiceName: BotConfig['voiceName'],
  style: string
): Promise<string | null> {
  const ttsResponse = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' },
        },
      },
    },
  });

  const data = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  return data ?? null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Synthesize natural receptionist speech via Gemini 3.8 Flash Lite TTS
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voiceName, tone } = req.body as {
        text?: string;
        voiceName?: BotConfig['voiceName'];
        tone?: BotConfig['tone'];
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const ai = getAIClient();
      const audioBase64 = await generateSpeechBase64(
        ai,
        text.trim(),
        voiceName || 'Kore',
        getToneVoiceStyle(tone || 'concierge')
      );

      if (!audioBase64) {
        res.status(502).json({ error: 'Voice synthesis returned empty audio.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TTS generation failed';
      console.error('TTS error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Transcribe recorded caller audio via Gemini 3.5 Transcribe
  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64) {
        res.status(400).json({ error: 'Audio data is required.' });
        return;
      }

      const ai = getAIClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: audioBase64,
              },
            },
            { text: 'Transcribe this phone caller audio accurately with punctuation.' },
          ],
        },
      });

      res.json({ text: (response.text ?? '').trim() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription failed';
      console.error('Transcribe error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Handle a single turn of an incoming call (starts call or processes caller utterance)
  app.post('/api/call/turn', async (req, res) => {
    try {
      const {
        config,
        history = [],
        callerMessage,
        includeAudio = true,
      } = req.body as {
        config: BotConfig;
        history?: Array<{ speaker: 'bot' | 'caller'; text: string }>;
        callerMessage?: string;
        includeAudio?: boolean;
      };

      if (!config) {
        res.status(400).json({ error: 'Bot configuration is required.' });
        return;
      }

      const ai = getAIClient();
      const systemInstruction = buildSystemInstruction(config);

      const formattedHistory = history
        .map((t) => `${t.speaker === 'bot' ? config.assistantName : 'Caller'}: ${t.text}`)
        .join('\n');

      const prompt =
        history.length === 0 && !callerMessage
          ? `An incoming phone call just connected. Answer the phone with your greeting and smoothly ask the first screening question.`
          : `Conversation so far:\n${formattedHistory}\n\nLatest Caller Statement: "${callerMessage ?? ''}"\n\nRespond as ${config.assistantName} following the screening questions. Ask the next unanswered question, or if all required questions are answered (or it's spam to reject), wrap up the call politely.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Spoken reply from the receptionist bot (1-3 concise sentences).',
              },
              isCallComplete: {
                type: Type.BOOLEAN,
                description:
                  'True if all required screening questions are answered or the call is being closed.',
              },
              isSpamDetected: {
                type: Type.BOOLEAN,
                description: 'True if the caller appears to be unsolicited spam, robocall, or cold sales.',
              },
              currentStepLabel: {
                type: Type.STRING,
                description: 'Short label of the current question or stage, e.g. Greeting, Caller Name, Reason, Closing.',
              },
            },
            required: ['reply', 'isCallComplete', 'isSpamDetected', 'currentStepLabel'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw) as {
        reply: string;
        isCallComplete: boolean;
        isSpamDetected: boolean;
        currentStepLabel: string;
      };

      let audioBase64: string | null = null;
      if (includeAudio && parsed.reply) {
        try {
          audioBase64 = await generateSpeechBase64(
            ai,
            parsed.reply,
            config.voiceName,
            getToneVoiceStyle(config.tone)
          );
        } catch (ttsErr) {
          console.warn('TTS optional synthesis skipped due to error:', ttsErr);
        }
      }

      res.json({
        reply: parsed.reply,
        isCallComplete: Boolean(parsed.isCallComplete),
        isSpamDetected: Boolean(parsed.isSpamDetected),
        currentStepLabel: parsed.currentStepLabel || 'Screening',
        audioBase64,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Call turn failed';
      console.error('Call turn error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Summarize completed call transcript into structured customer service intake answers
  app.post('/api/call/summarize', async (req, res) => {
    try {
      const { config, transcript, callerNumber } = req.body as {
        config: BotConfig;
        transcript: TranscriptTurn[];
        callerNumber?: string;
      };

      if (!config || !Array.isArray(transcript) || transcript.length === 0) {
        res.status(400).json({ error: 'Valid config and transcript are required.' });
        return;
      }

      const ai = getAIClient();
      const activeLabels = config.questions
        .filter((q) => q.enabled)
        .map((q) => q.fieldLabel)
        .join(', ');

      const transcriptText = transcript
        .map((t) => `${t.speaker === 'bot' ? config.assistantName : 'Caller'}: ${t.text}`)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this screened phone call transcript for ${config.ownerOrBusinessName} (caller number: ${callerNumber || 'Unknown'}).
Configured intake fields: ${activeLabels || 'Caller Name, Purpose, Urgency, Callback Info'}

Transcript:
${transcriptText}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              callerName: {
                type: Type.STRING,
                description: 'Extracted full name of the caller, or "Unknown Caller" if not given.',
              },
              intentCategory: {
                type: Type.STRING,
                description:
                  'Concise 1-2 word category such as Appointment, Delivery, Client Inquiry, Support, Urgent Matter, or Solicitation.',
              },
              status: {
                type: Type.STRING,
                description: 'Must be one of: Urgent, Needs Action, Screened, Blocked',
              },
              summary: {
                type: Type.STRING,
                description: 'Clear 1-2 sentence executive summary of what the caller wants.',
              },
              recommendedAction: {
                type: Type.STRING,
                description: 'Short suggested next action for the phone owner.',
              },
              extractedAnswers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionLabel: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['questionLabel', 'answer'],
                },
              },
            },
            required: [
              'callerName',
              'intentCategory',
              'status',
              'summary',
              'recommendedAction',
              'extractedAnswers',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        callerName: string;
        intentCategory: string;
        status: string;
        summary: string;
        recommendedAction: string;
        extractedAnswers: Array<{ questionLabel: string; answer: string }>;
      };

      const validStatuses = ['Urgent', 'Needs Action', 'Screened', 'Blocked'];
      const normalizedStatus = validStatuses.includes(parsed.status)
        ? parsed.status
        : 'Screened';

      res.json({
        ...parsed,
        status: normalizedStatus,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Call summary failed';
      console.error('Summarize error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Vite dev middleware or production static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = request.url || '';
    if (url.startsWith('/ws/live')) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type: 'init' | 'audio' | 'text' | 'end';
          config?: BotConfig;
          callerNumber?: string;
          data?: string;
          text?: string;
        };

        if (msg.type === 'init' && msg.config) {
          const ai = getAIClient();
          const systemInstruction = buildSystemInstruction(msg.config);

          liveSession = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: msg.config.voiceName || 'Kore' },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                safeSend({ type: 'ready' });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend({
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeSend({
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ type: 'audio', data: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  safeSend({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  safeSend({ type: 'turnComplete' });
                }
              },
              onerror: (errEvent) => {
                console.error('Gemini Live error:', errEvent);
                safeSend({
                  type: 'error',
                  error: 'Live voice session encountered a connection error.',
                });
              },
              onclose: () => {
                if (!isClosed) {
                  safeSend({ type: 'closed' });
                }
              },
            },
          });

          // Prompt the bot to immediately answer the ringing phone
          liveSession.sendRealtimeInput({
            text: `Incoming call from ${msg.callerNumber || 'an unknown number'} just connected. Answer the phone immediately with your greeting and ask your first screening question.`,
          });
        } else if (msg.type === 'audio' && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && msg.text && liveSession) {
          liveSession.sendRealtimeInput({
            text: msg.text,
          });
        } else if (msg.type === 'end') {
          isClosed = true;
          liveSession?.close();
          liveSession = null;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Live session error';
        console.error('WS live handler error:', err);
        safeSend({ type: 'error', error: message });
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CallDesk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CallDesk server:', err);
  process.exit(1);
});
