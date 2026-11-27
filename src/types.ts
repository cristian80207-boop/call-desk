export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export type BotTone = 'concierge' | 'direct' | 'medical' | 'sales_filter';

export type CallStatus = 'Needs Action' | 'Screened' | 'Blocked' | 'Urgent';

export interface ScreeningQuestion {
  id: string;
  fieldLabel: string;
  prompt: string;
  required: boolean;
  enabled: boolean;
}

export interface BotConfig {
  assistantName: string;
  ownerOrBusinessName: string;
  voiceName: VoiceName;
  tone: BotTone;
  greeting: string;
  closingMessage: string;
  autoRejectSpam: boolean;
  questions: ScreeningQuestion[];
}

export interface TranscriptTurn {
  id: string;
  speaker: 'bot' | 'caller';
  text: string;
  timestamp: string;
}

export interface ExtractedAnswer {
  questionLabel: string;
  answer: string;
}

export interface CallRecord {
  id: string;
  callerName: string;
  callerNumber: string;
  startedAt: string;
  durationSeconds: number;
  status: CallStatus;
  intentCategory: string;
  summary: string;
  recommendedAction: string;
  extractedAnswers: ExtractedAnswer[];
  transcript: TranscriptTurn[];
  resolved: boolean;
  mode: 'live-voice' | 'simulated';
}
