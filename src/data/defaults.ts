import type { BotConfig, CallRecord, VoiceName } from '../types';

export const VOICE_OPTIONS: Array<{
  id: VoiceName;
  label: string;
  descriptor: string;
}> = [
  { id: 'Kore', label: 'Kore', descriptor: 'Warm & balanced alto' },
  { id: 'Zephyr', label: 'Zephyr', descriptor: 'Bright & conversational' },
  { id: 'Puck', label: 'Puck', descriptor: 'Crisp & energetic' },
  { id: 'Charon', label: 'Charon', descriptor: 'Calm & composed baritone' },
  { id: 'Fenrir', label: 'Fenrir', descriptor: 'Direct & authoritative' },
];

export const DEFAULT_BOT_CONFIG: BotConfig = {
  assistantName: 'Maya',
  ownerOrBusinessName: 'My Mobile Line',
  voiceName: 'Kore',
  tone: 'concierge',
  greeting:
    "Hi, you've reached My Mobile Line's desk assistant, Maya. Who am I speaking with today, and how can I help?",
  closingMessage:
    "Thank you for those details. I've logged everything and will pass this straight over right away. Have a great day!",
  autoRejectSpam: true,
  questions: [
    {
      id: 'q-name',
      fieldLabel: 'Caller Name',
      prompt: 'May I have your full name and the company or organization you are calling from?',
      required: true,
      enabled: true,
    },
    {
      id: 'q-purpose',
      fieldLabel: 'Reason for Call',
      prompt: 'What is the main reason for your call today?',
      required: true,
      enabled: true,
    },
    {
      id: 'q-urgency',
      fieldLabel: 'Urgency & Timeline',
      prompt: 'Is this urgent or tied to a specific deadline today?',
      required: true,
      enabled: true,
    },
    {
      id: 'q-callback',
      fieldLabel: 'Callback Info',
      prompt: 'What is the best callback number or email address to reach you back?',
      required: false,
      enabled: true,
    },
  ],
};

export const SCRIPT_PRESETS: Array<{
  id: string;
  name: string;
  summary: string;
  config: Partial<BotConfig>;
}> = [
  {
    id: 'personal',
    name: 'Personal Screener',
    summary: 'Filters unknown callers, captures name, reason, and urgency.',
    config: DEFAULT_BOT_CONFIG,
  },
  {
    id: 'support',
    name: 'Customer Support',
    summary: 'Collects account email, order/ticket reference, and issue severity.',
    config: {
      assistantName: 'Maya',
      tone: 'concierge',
      greeting:
        'Thank you for calling Support Desk. I can gather your details right away so our team can resolve this quickly.',
      closingMessage:
        'Got it—your support intake is logged and prioritized for callback. Thank you for calling!',
      autoRejectSpam: true,
      questions: [
        {
          id: 's-name',
          fieldLabel: 'Customer Name',
          prompt: 'Could I start with your full name and account email?',
          required: true,
          enabled: true,
        },
        {
          id: 's-ref',
          fieldLabel: 'Order or Ticket ID',
          prompt: 'Do you have an order number or existing ticket ID handy?',
          required: false,
          enabled: true,
        },
        {
          id: 's-issue',
          fieldLabel: 'Issue Summary',
          prompt: 'Could you briefly describe the issue you are running into?',
          required: true,
          enabled: true,
        },
        {
          id: 's-impact',
          fieldLabel: 'Impact Level',
          prompt: 'Is this blocking your work right now, or is it a general question?',
          required: true,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'contractor',
    name: 'Service & Quotes',
    summary: 'Qualifies new client leads with project scope, address, and timeline.',
    config: {
      assistantName: 'Alex',
      tone: 'direct',
      greeting:
        "Hello, you've reached our intake line. I'm currently on another job—let me take a few quick project details so we can send an estimate.",
      closingMessage:
        "Perfect, I've saved your project details and will follow up with availability shortly.",
      autoRejectSpam: true,
      questions: [
        {
          id: 'c-name',
          fieldLabel: 'Client Name',
          prompt: 'Who am I speaking with today?',
          required: true,
          enabled: true,
        },
        {
          id: 'c-service',
          fieldLabel: 'Service Needed',
          prompt: 'What type of work or service are you looking to get done?',
          required: true,
          enabled: true,
        },
        {
          id: 'c-location',
          fieldLabel: 'Location / Neighborhood',
          prompt: 'What neighborhood or street address is the property located at?',
          required: true,
          enabled: true,
        },
        {
          id: 'c-timeline',
          fieldLabel: 'Target Timeline',
          prompt: 'How soon are you hoping to have this scheduled?',
          required: false,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'clinic',
    name: 'Appointment Triage',
    summary: 'Screens scheduling requests and flags urgent patient callbacks.',
    config: {
      assistantName: 'Elena',
      tone: 'medical',
      greeting:
        'Hello, thank you for calling the office. If this is an emergency, please hang up and dial 911. Otherwise, how can I assist you today?',
      closingMessage:
        'Thank you. I have recorded your request for our coordinator and they will follow up promptly.',
      autoRejectSpam: true,
      questions: [
        {
          id: 'm-name',
          fieldLabel: 'Patient Name',
          prompt: 'May I have your full name?',
          required: true,
          enabled: true,
        },
        {
          id: 'm-type',
          fieldLabel: 'Request Type',
          prompt: 'Are you calling to book an appointment, reschedule, or ask a billing or care question?',
          required: true,
          enabled: true,
        },
        {
          id: 'm-urgency',
          fieldLabel: 'Urgency',
          prompt: 'Are you experiencing urgent symptoms that need a same-day callback?',
          required: true,
          enabled: true,
        },
        {
          id: 'm-window',
          fieldLabel: 'Preferred Time',
          prompt: 'What days or times work best for your callback or visit?',
          required: false,
          enabled: true,
        },
      ],
    },
  },
];

export const INITIAL_CALL_RECORDS: CallRecord[] = [
  {
    id: 'call-seed-1',
    callerName: 'Marcus Vance',
    callerNumber: '+1 (415) 555-0148',
    startedAt: new Date(Date.now() - 1000 * 60 * 38).toISOString(),
    durationSeconds: 74,
    status: 'Urgent',
    intentCategory: 'Client Inquiry',
    summary:
      'Marcus Vance from Northstar Logistics called regarding tomorrow morning’s signed contract revision and requested confirmation before 9:00 AM.',
    recommendedAction: 'Call back or text confirmation before 9:00 AM.',
    extractedAnswers: [
      { questionLabel: 'Caller Name', answer: 'Marcus Vance, Northstar Logistics' },
      { questionLabel: 'Reason for Call', answer: 'Confirming signed MSA addendum for tomorrow’s kickoff' },
      { questionLabel: 'Urgency & Timeline', answer: 'Urgent — needs sign-off before 9:00 AM' },
      { questionLabel: 'Callback Info', answer: '415-555-0148 or mvance@northstar.example' },
    ],
    transcript: [
      {
        id: 't1',
        speaker: 'bot',
        text: "Hi, you've reached My Mobile Line's desk assistant, Maya. Who am I speaking with today, and how can I help?",
        timestamp: '10:02 AM',
      },
      {
        id: 't2',
        speaker: 'caller',
        text: 'Hi Maya, this is Marcus Vance with Northstar Logistics. I need to confirm the signed addendum before tomorrow morning.',
        timestamp: '10:02 AM',
      },
      {
        id: 't3',
        speaker: 'bot',
        text: 'Thanks, Marcus. Is this tied to a specific deadline today or tomorrow morning?',
        timestamp: '10:03 AM',
      },
      {
        id: 't4',
        speaker: 'caller',
        text: 'Yes, we need confirmation before 9 AM tomorrow. You can reach me back on this number.',
        timestamp: '10:03 AM',
      },
    ],
    resolved: false,
    mode: 'live-voice',
  },
  {
    id: 'call-seed-2',
    callerName: 'Courier Dispatch',
    callerNumber: '+1 (415) 555-0192',
    startedAt: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
    durationSeconds: 46,
    status: 'Screened',
    intentCategory: 'Delivery',
    summary:
      'Building parcel courier confirmed the fragile hardware package was left in Locker #4 with access code 8842.',
    recommendedAction: 'Pick up package from Locker #4.',
    extractedAnswers: [
      { questionLabel: 'Caller Name', answer: 'Metro Courier Dispatch' },
      { questionLabel: 'Reason for Call', answer: 'Delivery drop-off confirmation for Locker #4' },
      { questionLabel: 'Urgency & Timeline', answer: 'Standard — stored in temperature-safe locker' },
      { questionLabel: 'Callback Info', answer: 'Locker code 8842' },
    ],
    transcript: [
      {
        id: 't21',
        speaker: 'bot',
        text: "Hi, you've reached My Mobile Line's desk assistant, Maya. Who am I speaking with today, and how can I help?",
        timestamp: '08:15 AM',
      },
      {
        id: 't22',
        speaker: 'caller',
        text: 'Metro Courier here with a hardware delivery. Nobody buzzed the gate, so I placed it in Locker 4. Code is 8842.',
        timestamp: '08:15 AM',
      },
    ],
    resolved: true,
    mode: 'simulated',
  },
  {
    id: 'call-seed-3',
    callerName: 'Unknown Solicitor',
    callerNumber: '+1 (800) 555-0119',
    startedAt: new Date(Date.now() - 1000 * 60 * 320).toISOString(),
    durationSeconds: 19,
    status: 'Blocked',
    intentCategory: 'Solicitation',
    summary:
      'Caller offered unsolicited merchant credit card rate refinancing. Maya politely declined and ended the call.',
    recommendedAction: 'No action needed — automatically declined.',
    extractedAnswers: [
      { questionLabel: 'Caller Name', answer: 'Merchant Services Promotion' },
      { questionLabel: 'Reason for Call', answer: 'Unsolicited credit rate offer' },
    ],
    transcript: [
      {
        id: 't31',
        speaker: 'bot',
        text: "Hi, you've reached My Mobile Line's desk assistant, Maya. Who am I speaking with today?",
        timestamp: '05:20 AM',
      },
      {
        id: 't32',
        speaker: 'caller',
        text: 'Hello! We are calling business owners about lowering your merchant processing fees by 40 percent.',
        timestamp: '05:20 AM',
      },
      {
        id: 't33',
        speaker: 'bot',
        text: 'Thank you, however this line does not accept unsolicited sales calls. Have a good day.',
        timestamp: '05:20 AM',
      },
    ],
    resolved: true,
    mode: 'simulated',
  },
];
