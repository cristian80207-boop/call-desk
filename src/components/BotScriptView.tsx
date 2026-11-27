import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SCRIPT_PRESETS, VOICE_OPTIONS } from '../data/defaults';
import type { BotConfig, BotTone, ScreeningQuestion } from '../types';
import { playBase64Wav } from '../utils/audio';

interface BotScriptViewProps {
  config: BotConfig;
  onChange: (next: BotConfig) => void;
}

const TONE_OPTIONS: Array<{ id: BotTone; label: string; desc: string }> = [
  { id: 'concierge', label: 'Warm Concierge', desc: 'Polite, welcoming, helpful' },
  { id: 'direct', label: 'Direct Gatekeeper', desc: 'Crisp, fast, straight to questions' },
  { id: 'medical', label: 'Care Triage', desc: 'Calm, empathetic, urgency-aware' },
  { id: 'sales_filter', label: 'Strict Spam Filter', desc: 'Polite but firm against pitches' },
];

export const BotScriptView: React.FC<BotScriptViewProps> = ({ config, onChange }) => {
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const audioRef = useRef<{ stop: () => void } | null>(null);

  const flashSaved = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const updateConfig = (patch: Partial<BotConfig>) => {
    onChange({ ...config, ...patch });
    flashSaved();
  };

  const handleTestVoice = async () => {
    audioRef.current?.stop();
    setTestingVoice(true);
    setVoiceError(null);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: config.greeting,
          voiceName: config.voiceName,
          tone: config.tone,
        }),
      });
      const data = (await res.json()) as { audioBase64?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not preview voice');
      }
      const ctrl = playBase64Wav(data.audioBase64);
      audioRef.current = ctrl;
      await ctrl.finished;
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice preview failed');
    } finally {
      setTestingVoice(false);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = SCRIPT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      ...config,
      ...preset.config,
      questions: preset.config.questions
        ? preset.config.questions.map((q) => ({ ...q }))
        : config.questions,
    });
    flashSaved();
  };

  const updateQuestion = (id: string, patch: Partial<ScreeningQuestion>) => {
    updateConfig({
      questions: config.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    });
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= config.questions.length) return;
    const copy = [...config.questions];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    updateConfig({ questions: copy });
  };

  const removeQuestion = (id: string) => {
    updateConfig({
      questions: config.questions.filter((q) => q.id !== id),
    });
  };

  const addQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newPrompt.trim()) return;
    const next: ScreeningQuestion = {
      id: `q-${Date.now()}`,
      fieldLabel: newLabel.trim(),
      prompt: newPrompt.trim(),
      required: true,
      enabled: true,
    };
    updateConfig({ questions: [...config.questions, next] });
    setNewLabel('');
    setNewPrompt('');
  };

  return (
    <div className="space-y-6">
      {/* Header + Auto-saved confirmation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Customer Service Script & Questions
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Customize how your AI receptionist answers the phone, its voice, and the intake questions it asks every caller.
          </p>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            <span>Changes saved to device</span>
          </span>
        )}
      </div>

      {/* Preset Templates */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="text-xs font-semibold text-slate-500">
          Quick Script Templates
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SCRIPT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset.id)}
              className="flex min-h-[76px] flex-col items-start justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/50"
            >
              <span className="font-display text-sm font-semibold text-slate-900">
                {preset.name}
              </span>
              <span className="mt-1 text-xs leading-snug text-slate-600">
                {preset.summary}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Persona, Voice & Greeting */}
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bot-name"
                className="block text-xs font-medium text-slate-600"
              >
                Bot Name
              </label>
              <input
                id="bot-name"
                type="text"
                value={config.assistantName}
                onChange={(e) => updateConfig({ assistantName: e.target.value })}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="owner-name"
                className="block text-xs font-medium text-slate-600"
              >
                Your Name or Line
              </label>
              <input
                id="owner-name"
                type="text"
                value={config.ownerOrBusinessName}
                onChange={(e) =>
                  updateConfig({ ownerOrBusinessName: e.target.value })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Voice Selection + Live TTS Preview */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-600">
                Receptionist Voice
              </label>
              <button
                type="button"
                onClick={() => void handleTestVoice()}
                disabled={testingVoice}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {testingVoice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-blue-700" />
                )}
                <span>Preview Greeting</span>
              </button>
            </div>

            {voiceError && (
              <p className="mt-1.5 text-xs text-red-700">{voiceError}</p>
            )}

            <div className="mt-2 grid grid-cols-1 gap-2">
              {VOICE_OPTIONS.map((v) => {
                const selected = config.voiceName === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => updateConfig({ voiceName: v.id })}
                    className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/60 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-sm font-semibold">{v.label}</span>
                    <span className="text-xs text-slate-500">{v.descriptor}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tone */}
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Screening Tone
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {TONE_OPTIONS.map((t) => {
                const selected = config.tone === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updateConfig({ tone: t.id })}
                    className={`min-h-[54px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      {t.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {t.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Opening & Closing Scripts */}
          <div>
            <label
              htmlFor="greeting-script"
              className="block text-xs font-medium text-slate-600"
            >
              Opening Greeting
            </label>
            <textarea
              id="greeting-script"
              rows={3}
              value={config.greeting}
              onChange={(e) => updateConfig({ greeting: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="closing-script"
              className="block text-xs font-medium text-slate-600"
            >
              Closing Message
            </label>
            <textarea
              id="closing-script"
              rows={2}
              value={config.closingMessage}
              onChange={(e) => updateConfig({ closingMessage: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Auto-reject spam */}
          <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Auto-decline telemarketers & robocalls
              </div>
              <div className="text-xs text-slate-500">
                Bot politely refuses cold sales pitches and closes the call.
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.autoRejectSpam}
              onChange={(e) => updateConfig({ autoRejectSpam: e.target.checked })}
              className="h-5 w-5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
          </label>
        </div>

        {/* Right: Ordered Screening Questions Builder */}
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Ordered Screening Questions
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              The bot asks these customer service intake questions in order and captures each answer into your call summary.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {config.questions.map((q, index) => (
              <div key={q.id} className="space-y-3 py-4 first:pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-400">
                      0{index + 1}
                    </span>
                    <input
                      type="text"
                      value={q.fieldLabel}
                      onChange={(e) =>
                        updateQuestion(q.id, { fieldLabel: e.target.value })
                      }
                      aria-label="Question field label"
                      className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 py-1 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQuestion(q.id, { required: !q.required })}
                      className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        q.required
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {q.required ? 'Required' : 'Optional'}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateQuestion(q.id, { enabled: !q.enabled })}
                      className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        q.enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {q.enabled ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQuestion(index, -1)}
                      disabled={index === 0}
                      aria-label="Move question up"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQuestion(index, 1)}
                      disabled={index === config.questions.length - 1}
                      aria-label="Move question down"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      aria-label="Delete question"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={q.prompt}
                  onChange={(e) =>
                    updateQuestion(q.id, { prompt: e.target.value })
                  }
                  aria-label="Spoken screening question"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Add New Question Form */}
          <form
            onSubmit={addQuestion}
            className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4"
          >
            <div className="text-xs font-semibold text-slate-700">
              Add New Screening Question
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Field label (e.g. Account ID)"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <input
                type="text"
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                placeholder="What should the bot ask the caller?"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none sm:col-span-2"
              />
            </div>
            <button
              type="submit"
              disabled={!newLabel.trim() || !newPrompt.trim()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              <span>Add Question</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
