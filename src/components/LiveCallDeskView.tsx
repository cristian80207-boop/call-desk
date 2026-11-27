import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { BotConfig, CallRecord, TranscriptTurn } from '../types';
import {
  PcmAudioPlayer,
  float32ToPcm16Base64,
  playBase64Wav,
  playSoftRingTone,
} from '../utils/audio';

interface LiveCallDeskViewProps {
  config: BotConfig;
  onCallSaved: (record: CallRecord) => void;
  onViewCallInbox: () => void;
}

type DeskMode = 'live-voice' | 'interactive';
type CallPhase = 'idle' | 'ringing' | 'active' | 'summarizing' | 'saved';

const CALLER_SCENARIOS = [
  {
    label: 'Urgent Client',
    number: '+1 (415) 555-0184',
    sampleReply:
      "Hi, this is Priya Patel from Harborline Design. I'm calling about the storefront launch sign-off due at 3 PM today. My number is 415-555-0184.",
  },
  {
    label: 'Delivery Driver',
    number: '+1 (628) 555-0131',
    sampleReply:
      "Hey, I'm outside with a signature-required freight delivery for Jordan. Need gate code or drop instructions in the next 5 minutes.",
  },
  {
    label: 'Telemarketer',
    number: '+1 (888) 555-0190',
    sampleReply:
      'Hello! Calling from Apex Business Funding with a pre-approved working capital credit line for your business.',
  },
  {
    label: 'Appointment',
    number: '+1 (510) 555-0167',
    sampleReply:
      'Hi, this is David Kim. I would like to schedule a 30-minute consultation sometime Thursday afternoon if available.',
  },
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const LiveCallDeskView: React.FC<LiveCallDeskViewProps> = ({
  config,
  onCallSaved,
  onViewCallInbox,
}) => {
  const [mode, setMode] = useState<DeskMode>('interactive');
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [callerNumber, setCallerNumber] = useState('+1 (415) 555-0184');
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [currentStep, setCurrentStep] = useState('Ready');
  const [callerInput, setCallerInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<CallRecord | null>(null);
  const [isRecordingClip, setIsRecordingClip] = useState(false);

  // Refs for WebSocket / AudioContext / Timer cleanup
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pcmPlayerRef = useRef<PcmAudioPlayer | null>(null);
  const wavControllerRef = useRef<{ stop: () => void } | null>(null);
  const stopRingRef = useRef<(() => void) | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const isMutedRef = useRef(false);
  const callStartMsRef = useRef<number>(0);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const liveOutputBufferRef = useRef('');
  const liveInputBufferRef = useRef('');

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    if (phase !== 'active') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - callStartMsRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    return () => {
      cleanupMediaAndSockets();
    };
  }, []);

  const cleanupMediaAndSockets = () => {
    stopRingRef.current?.();
    stopRingRef.current = null;

    wavControllerRef.current?.stop();
    wavControllerRef.current = null;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      void inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'end' }));
      }
      wsRef.current.close();
      wsRef.current = null;
    }
    if (pcmPlayerRef.current) {
      pcmPlayerRef.current.close();
      pcmPlayerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setMicLevel(0);
  };

  const triggerIncomingRing = () => {
    cleanupMediaAndSockets();
    setErrorMessage(null);
    setSavedSummary(null);
    setTranscript([]);
    setElapsedSeconds(0);
    setPhase('ringing');
    stopRingRef.current = playSoftRingTone();
  };

  const declineRing = () => {
    stopRingRef.current?.();
    stopRingRef.current = null;
    setPhase('idle');
  };

  const startCall = async (chosenMode: DeskMode = mode) => {
    stopRingRef.current?.();
    stopRingRef.current = null;
    setErrorMessage(null);
    setSavedSummary(null);
    setTranscript([]);
    setElapsedSeconds(0);
    callStartMsRef.current = Date.now();
    liveOutputBufferRef.current = '';
    liveInputBufferRef.current = '';

    if (chosenMode === 'live-voice') {
      await startLiveVoiceSession();
    } else {
      await startInteractiveSession();
    }
  };

  const startLiveVoiceSession = async () => {
    try {
      setPhase('active');
      setCurrentStep('Connecting live voice');

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      const player = new PcmAudioPlayer();
      pcmPlayerRef.current = player;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (event) => {
        const channel = event.inputBuffer.getChannelData(0);
        // Calculate RMS for visual meter
        let sum = 0;
        for (let i = 0; i < channel.length; i++) {
          sum += channel[i] * channel[i];
        }
        const rms = Math.sqrt(sum / channel.length);
        setMicLevel(isMutedRef.current ? 0 : Math.min(1, rms * 6));

        if (!isMutedRef.current && ws.readyState === WebSocket.OPEN) {
          const b64 = float32ToPcm16Base64(channel);
          ws.send(JSON.stringify({ type: 'audio', data: b64 }));
        }
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            config,
            callerNumber,
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          data?: string;
          text?: string;
          error?: string;
        };

        if (msg.type === 'ready') {
          setCurrentStep('Live Screening Active');
        } else if (msg.type === 'audio' && msg.data) {
          player.enqueue(msg.data);
        } else if (msg.type === 'interrupted') {
          player.interrupt();
        } else if (msg.type === 'outputTranscript' && msg.text) {
          liveOutputBufferRef.current += msg.text;
          const fullText = liveOutputBufferRef.current.trim();
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'bot' && last.id.startsWith('live-bot-')) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: fullText },
              ];
            }
            return [
              ...prev,
              {
                id: `live-bot-${Date.now()}`,
                speaker: 'bot',
                text: fullText,
                timestamp: nowTimeLabel(),
              },
            ];
          });
        } else if (msg.type === 'inputTranscript' && msg.text) {
          liveInputBufferRef.current += msg.text;
          const fullText = liveInputBufferRef.current.trim();
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'caller' && last.id.startsWith('live-caller-')) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: fullText },
              ];
            }
            return [
              ...prev,
              {
                id: `live-caller-${Date.now()}`,
                speaker: 'caller',
                text: fullText,
                timestamp: nowTimeLabel(),
              },
            ];
          });
        } else if (msg.type === 'turnComplete') {
          liveOutputBufferRef.current = '';
          liveInputBufferRef.current = '';
        } else if (msg.type === 'error') {
          setErrorMessage(msg.error || 'Live voice session error.');
        }
      };

      ws.onerror = () => {
        setErrorMessage(
          'Could not connect live audio stream. You can use Interactive Screening mode instead.'
        );
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access is required for Live Voice mode.';
      setErrorMessage(
        `${msg} Switch to Interactive Screening mode to test with voice playback + text or push-to-talk.`
      );
      cleanupMediaAndSockets();
      setPhase('idle');
    }
  };

  const startInteractiveSession = async () => {
    setPhase('active');
    setIsSending(true);
    setCurrentStep('Answering call');
    try {
      const res = await fetch('/api/call/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          history: [],
          includeAudio: voiceEnabled,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        currentStepLabel?: string;
        audioBase64?: string | null;
        error?: string;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to answer call');
      }

      const botTurn: TranscriptTurn = {
        id: `bot-${Date.now()}`,
        speaker: 'bot',
        text: data.reply || config.greeting,
        timestamp: nowTimeLabel(),
      };
      setTranscript([botTurn]);
      setCurrentStep(data.currentStepLabel || 'Greeting');

      if (voiceEnabled && data.audioBase64) {
        wavControllerRef.current?.stop();
        wavControllerRef.current = playBase64Wav(data.audioBase64);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start call.');
      setPhase('idle');
    } finally {
      setIsSending(false);
    }
  };

  const sendInteractiveCallerMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending || phase !== 'active') return;

    wavControllerRef.current?.stop();
    const callerTurn: TranscriptTurn = {
      id: `caller-${Date.now()}`,
      speaker: 'caller',
      text: trimmed,
      timestamp: nowTimeLabel(),
    };
    const updatedHistory = [...transcript, callerTurn];
    setTranscript(updatedHistory);
    setCallerInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/call/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          history: updatedHistory.map((t) => ({ speaker: t.speaker, text: t.text })),
          callerMessage: trimmed,
          includeAudio: voiceEnabled,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        isCallComplete?: boolean;
        isSpamDetected?: boolean;
        currentStepLabel?: string;
        audioBase64?: string | null;
        error?: string;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to process caller response');
      }

      const botTurn: TranscriptTurn = {
        id: `bot-${Date.now() + 1}`,
        speaker: 'bot',
        text: data.reply || config.closingMessage,
        timestamp: nowTimeLabel(),
      };
      const nextTranscript = [...updatedHistory, botTurn];
      setTranscript(nextTranscript);
      setCurrentStep(data.currentStepLabel || 'Screening');

      if (voiceEnabled && data.audioBase64) {
        const controller = playBase64Wav(data.audioBase64);
        wavControllerRef.current = controller;
        if (data.isCallComplete) {
          await controller.finished;
        }
      }

      if (data.isCallComplete) {
        await endAndSummarizeCall(nextTranscript);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Call turn failed.');
    } finally {
      setIsSending(false);
    }
  };

  const togglePushToTalk = async () => {
    if (isRecordingClip) {
      mediaRecorderRef.current?.stop();
      setIsRecordingClip(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setIsSending(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = reader.result as string;
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (res.ok && data.text) {
            setIsSending(false);
            await sendInteractiveCallerMessage(data.text);
            return;
          } else {
            throw new Error(data.error || 'Could not transcribe audio');
          }
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Voice transcription failed'
          );
        } finally {
          setIsSending(false);
        }
      };

      recorder.start();
      setIsRecordingClip(true);
    } catch {
      setErrorMessage('Microphone permission denied or unavailable.');
    }
  };

  const endAndSummarizeCall = async (overrideTranscript?: TranscriptTurn[]) => {
    const finalTranscript = overrideTranscript ?? transcript;
    const finalDuration = Math.max(
      1,
      elapsedSeconds || Math.floor((Date.now() - callStartMsRef.current) / 1000)
    );
    cleanupMediaAndSockets();

    if (finalTranscript.length === 0) {
      setPhase('idle');
      return;
    }

    setPhase('summarizing');
    try {
      const res = await fetch('/api/call/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          transcript: finalTranscript,
          callerNumber,
          durationSeconds: finalDuration,
        }),
      });
      const data = (await res.json()) as {
        callerName?: string;
        intentCategory?: string;
        status?: CallRecord['status'];
        summary?: string;
        recommendedAction?: string;
        extractedAnswers?: CallRecord['extractedAnswers'];
        error?: string;
      };

      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to summarize call');
      }

      const record: CallRecord = {
        id: `call-${Date.now()}`,
        callerName: data.callerName || 'Unknown Caller',
        callerNumber,
        startedAt: new Date(callStartMsRef.current || Date.now()).toISOString(),
        durationSeconds: finalDuration,
        status: data.status || 'Screened',
        intentCategory: data.intentCategory || 'General Inquiry',
        summary: data.summary || 'Caller spoke with AI receptionist.',
        recommendedAction: data.recommendedAction || 'Review call transcript.',
        extractedAnswers: data.extractedAnswers || [],
        transcript: finalTranscript,
        resolved: data.status === 'Blocked',
        mode: mode === 'live-voice' ? 'live-voice' : 'simulated',
      };

      onCallSaved(record);
      setSavedSummary(record);
      setPhase('saved');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not summarize call log.'
      );
      setPhase('idle');
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left Panel: Call Control & Mode Selector */}
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            AI Call Answering Desk
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Answer a live call over speakerphone or test how {config.assistantName} screens callers using your questions.
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
          role="tablist"
        >
          <button
            type="button"
            disabled={phase === 'active' || phase === 'ringing'}
            onClick={() => setMode('interactive')}
            className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'interactive'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            } disabled:opacity-50`}
          >
            Voice + Text Test
          </button>
          <button
            type="button"
            disabled={phase === 'active' || phase === 'ringing'}
            onClick={() => setMode('live-voice')}
            className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'live-voice'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            } disabled:opacity-50`}
          >
            Live Mic Stream
          </button>
        </div>

        {/* Caller Number Input */}
        <div>
          <label
            htmlFor="caller-number-input"
            className="block text-xs font-medium text-slate-600"
          >
            Incoming Caller Number
          </label>
          <input
            id="caller-number-input"
            type="tel"
            value={callerNumber}
            disabled={phase === 'active'}
            onChange={(e) => setCallerNumber(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Voice Audio Toggle in Interactive Mode */}
        {mode === 'interactive' && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Speak Bot Replies Aloud
              </div>
              <div className="text-xs text-slate-500">
                Voice: {config.voiceName}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) wavControllerRef.current?.stop();
                setVoiceEnabled((v) => !v);
              }}
              aria-pressed={voiceEnabled}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                voiceEnabled
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {voiceEnabled ? (
                <>
                  <Volume2 className="h-4 w-4" />
                  <span>Audio On</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Active Screening Questions Preview */}
        <div className="border-t border-slate-100 pt-4">
          <div className="text-xs font-semibold text-slate-500">
            Active Screening Questions ({config.questions.filter((q) => q.enabled).length})
          </div>
          <ol className="mt-2.5 space-y-2">
            {config.questions
              .filter((q) => q.enabled)
              .map((q, idx) => (
                <li
                  key={q.id}
                  className="flex items-start gap-2.5 text-xs text-slate-700"
                >
                  <span className="font-mono font-semibold text-blue-700">
                    0{idx + 1}.
                  </span>
                  <span>
                    <strong className="font-medium text-slate-900">
                      {q.fieldLabel}:
                    </strong>{' '}
                    {q.prompt}
                  </span>
                </li>
              ))}
          </ol>
        </div>

        {/* Primary Action Controls */}
        {phase === 'idle' || phase === 'saved' ? (
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => void startCall(mode)}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 active:scale-[0.99]"
            >
              <PhoneCall className="h-4 w-4 shrink-0" />
              <span>
                {mode === 'live-voice'
                  ? 'Start Live Voice Screening'
                  : 'Answer & Start Screening'}
              </span>
            </button>
            <button
              type="button"
              onClick={triggerIncomingRing}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <PhoneIncoming className="h-4 w-4 shrink-0" />
              <span>Simulate Incoming Ring</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Right Panel: Active Call Stage */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
        {errorMessage && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMessage}
          </div>
        )}

        {/* IDLE STATE */}
        {phase === 'idle' && (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-blue-700">
              <Phone className="h-7 w-7" />
            </div>
            <h3 className="mt-4 font-display text-lg font-semibold text-slate-900">
              {config.assistantName} is standing by
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-600">
              Start a call to hear {config.assistantName} greet the caller, ask your customer service questions one by one, and log a structured summary to your Calls inbox.
            </p>
          </div>
        )}

        {/* RINGING STATE */}
        {phase === 'ringing' && (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <div className="text-xs font-semibold tracking-wide text-blue-700">
              Incoming Call
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-slate-900">
              {callerNumber}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Tap below to let {config.assistantName} answer and screen this caller.
            </p>

            <div className="mt-8 flex w-full max-w-xs items-center gap-3">
              <button
                type="button"
                onClick={declineRing}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PhoneOff className="h-4 w-4 text-red-600" />
                <span>Ignore</span>
              </button>
              <button
                type="button"
                onClick={() => void startCall(mode)}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <PhoneCall className="h-4 w-4" />
                <span>Bot Answer</span>
              </button>
            </div>
          </div>
        )}

        {/* ACTIVE CALL STATE */}
        {phase === 'active' && (
          <div className="flex flex-col space-y-5">
            {/* Call Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  <span className="font-display text-base font-semibold text-slate-900">
                    {callerNumber}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                  <span>{currentStep}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{formatTimer(elapsedSeconds)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {mode === 'live-voice' && (
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isMuted
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    <span>{isMuted ? 'Unmute' : 'Mute Mic'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void endAndSummarizeCall()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span>End & Save Brief</span>
                </button>
              </div>
            </div>

            {/* Live Audio Meter (Live Voice Mode) */}
            {mode === 'live-voice' && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <Mic className="h-4 w-4 shrink-0 text-blue-700" />
                <div className="flex flex-1 items-center gap-1.5">
                  {Array.from({ length: 16 }).map((_, idx) => {
                    const threshold = (idx + 1) / 16;
                    const active = micLevel >= threshold * 0.65;
                    return (
                      <div
                        key={idx}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          active ? 'bg-blue-700' : 'bg-slate-200'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-medium text-slate-600">
                  {isMuted ? 'Muted' : 'Speak as caller'}
                </span>
              </div>
            )}

            {/* Live Transcript Feed */}
            <div className="max-h-[320px] min-h-[220px] space-y-3 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              {transcript.length === 0 ? (
                <div className="flex h-36 items-center justify-center text-sm text-slate-500">
                  {isSending ? 'Connecting receptionist voice...' : 'Listening for speech...'}
                </div>
              ) : (
                transcript.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${
                      turn.speaker === 'caller' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">
                        {turn.speaker === 'bot' ? config.assistantName : 'Caller'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{turn.timestamp}</span>
                    </div>
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        turn.speaker === 'bot'
                          ? 'border border-slate-200 bg-white text-slate-900'
                          : 'bg-blue-700 text-white'
                      }`}
                    >
                      {turn.text}
                    </div>
                  </div>
                ))
              )}
              <div ref={transcriptEndRef} />
            </div>

            {/* Caller Input Area (Interactive Mode) */}
            {mode === 'interactive' && (
              <div className="space-y-3 pt-1">
                {/* Quick Sample Caller Replies */}
                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-500">
                    Quick caller test replies:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CALLER_SCENARIOS.map((sc) => (
                      <button
                        key={sc.label}
                        type="button"
                        disabled={isSending}
                        onClick={() => {
                          setCallerNumber(sc.number);
                          void sendInteractiveCallerMessage(sc.sampleReply);
                        }}
                        className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-50"
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Text + Mic Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendInteractiveCallerMessage(callerInput);
                  }}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void togglePushToTalk()}
                    disabled={isSending && !isRecordingClip}
                    aria-label={isRecordingClip ? 'Stop recording' : 'Speak as caller'}
                    className={`flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      isRecordingClip
                        ? 'border-red-300 bg-red-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <input
                    type="text"
                    value={callerInput}
                    onChange={(e) => setCallerInput(e.target.value)}
                    placeholder={
                      isRecordingClip
                        ? 'Recording voice... tap mic to finish'
                        : 'Respond as the caller...'
                    }
                    disabled={isSending || isRecordingClip}
                    className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isSending || !callerInput.trim()}
                    className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
                  >
                    {isSending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* SUMMARIZING STATE */}
        {phase === 'summarizing' && (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
            <h3 className="mt-4 font-display text-base font-semibold text-slate-900">
              Extracting caller answers & summary...
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Organizing responses against your customer service questions.
            </p>
          </div>
        )}

        {/* SAVED SUMMARY STATE */}
        {phase === 'saved' && savedSummary && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Call Screened & Logged
                  </h3>
                  <p className="text-xs text-slate-500">
                    {savedSummary.callerName} · {savedSummary.intentCategory} ·{' '}
                    {savedSummary.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onViewCallInbox}
                className="min-h-[40px] rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                View in Calls Inbox
              </button>
            </div>

            <p className="text-sm leading-relaxed text-slate-800">
              {savedSummary.summary}
            </p>

            {savedSummary.extractedAnswers.length > 0 && (
              <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
                {savedSummary.extractedAnswers.map((item, idx) => (
                  <div
                    key={`${item.questionLabel}-${idx}`}
                    className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4"
                  >
                    <dt className="text-xs font-medium text-slate-500">
                      {item.questionLabel}
                    </dt>
                    <dd className="text-sm font-medium text-slate-900 sm:col-span-2">
                      {item.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
