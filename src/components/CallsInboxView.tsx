import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  PhoneIncoming,
  ShieldBan,
  Trash2,
  X,
} from 'lucide-react';
import type { CallRecord, CallStatus } from '../types';

interface CallsInboxViewProps {
  calls: CallRecord[];
  onToggleResolved: (id: string) => void;
  onDeleteCall: (id: string) => void;
  onStartNewCall: () => void;
}

type FilterOption = 'All' | CallStatus;

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function StatusLabel({ status, resolved }: { status: CallStatus; resolved: boolean }) {
  if (resolved && status !== 'Blocked') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>Resolved</span>
      </span>
    );
  }
  switch (status) {
    case 'Urgent':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Urgent</span>
        </span>
      );
    case 'Needs Action':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
          <PhoneIncoming className="h-3.5 w-3.5 shrink-0" />
          <span>Needs Action</span>
        </span>
      );
    case 'Blocked':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
          <ShieldBan className="h-3.5 w-3.5 shrink-0" />
          <span>Declined</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>Screened</span>
        </span>
      );
  }
}

export const CallsInboxView: React.FC<CallsInboxViewProps> = ({
  calls,
  onToggleResolved,
  onDeleteCall,
  onStartNewCall,
}) => {
  const [filter, setFilter] = useState<FilterOption>('All');
  const [selectedId, setSelectedId] = useState<string | null>(calls[0]?.id ?? null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredCalls = useMemo(() => {
    if (filter === 'All') return calls;
    return calls.filter((c) => c.status === filter);
  }, [calls, filter]);

  const activeCall = useMemo(() => {
    return (
      filteredCalls.find((c) => c.id === selectedId) ??
      filteredCalls[0] ??
      null
    );
  }, [filteredCalls, selectedId]);

  const urgentCount = calls.filter((c) => c.status === 'Urgent' && !c.resolved).length;
  const screenedCount = calls.length;
  const blockedCount = calls.filter((c) => c.status === 'Blocked').length;

  const handleSelectCall = (id: string) => {
    setSelectedId(id);
    setMobileDetailOpen(true);
  };

  const handleCopySummary = async (call: CallRecord) => {
    const lines = [
      `Caller: ${call.callerName} (${call.callerNumber})`,
      `Category: ${call.intentCategory} · Status: ${call.status}`,
      `Summary: ${call.summary}`,
      `Recommended Action: ${call.recommendedAction}`,
      '',
      'Intake Answers:',
      ...call.extractedAnswers.map((a) => `- ${a.questionLabel}: ${a.answer}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(call.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const filterTabs: FilterOption[] = ['All', 'Urgent', 'Needs Action', 'Screened', 'Blocked'];

  return (
    <div className="space-y-6">
      {/* Compact Overview Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Screened Calls</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900">
            {screenedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Open Urgent</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-700">
            {urgentCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Spam Declined</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-700">
            {blockedCount}
          </div>
        </div>
      </div>

      {/* Filter Bar + Quick Answer CTA */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1"
          role="tablist"
          aria-label="Filter calls by status"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onStartNewCall}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <PhoneIncoming className="h-4 w-4 shrink-0" />
          <span>Answer or Test a Call</span>
        </button>
      </div>

      {/* Master-Detail Grid */}
      {filteredCalls.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="font-display text-base font-semibold text-slate-900">
            No calls match this filter
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Switch filters or run a live screening call to populate your inbox.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Call List */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-5">
            <div className="divide-y divide-slate-100">
              {filteredCalls.map((call) => {
                const isSelected = activeCall?.id === call.id;
                return (
                  <button
                    key={call.id}
                    type="button"
                    onClick={() => handleSelectCall(call.id)}
                    className={`flex min-h-[72px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-sm font-semibold text-slate-900">
                          {call.callerName}
                        </span>
                        <StatusLabel status={call.status} resolved={call.resolved} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>{call.intentCategory}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatDuration(call.durationSeconds)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(call.startedAt)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-1 text-xs text-slate-600">
                        {call.summary}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 lg:hidden" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Desktop Detail Card */}
          {activeCall && (
            <div className="hidden rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 lg:block">
              <CallDetailContent
                call={activeCall}
                copied={copiedId === activeCall.id}
                onCopy={() => void handleCopySummary(activeCall)}
                onToggleResolved={() => onToggleResolved(activeCall.id)}
                onDelete={() => onDeleteCall(activeCall.id)}
              />
            </div>
          )}
        </div>
      )}

      {/* Mobile Bottom Sheet Detail Drawer */}
      {mobileDetailOpen && activeCall && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-white px-5 pb-8 pt-3 shadow-xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-display text-base font-semibold text-slate-900">
                Screened Call Details
              </span>
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                aria-label="Close call details"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CallDetailContent
              call={activeCall}
              copied={copiedId === activeCall.id}
              onCopy={() => void handleCopySummary(activeCall)}
              onToggleResolved={() => onToggleResolved(activeCall.id)}
              onDelete={() => {
                onDeleteCall(activeCall.id);
                setMobileDetailOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface CallDetailContentProps {
  call: CallRecord;
  copied: boolean;
  onCopy: () => void;
  onToggleResolved: () => void;
  onDelete: () => void;
}

const CallDetailContent: React.FC<CallDetailContentProps> = ({
  call,
  copied,
  onCopy,
  onToggleResolved,
  onDelete,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              {call.callerName}
            </h2>
            <StatusLabel status={call.status} resolved={call.resolved} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono text-slate-700">{call.callerNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{call.intentCategory}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{formatDuration(call.durationSeconds)}</span>
            <span aria-hidden="true">·</span>
            <span>{call.mode === 'live-voice' ? 'Live Voice AI' : 'Interactive Screen'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            <span>{copied ? 'Copied' : 'Copy Brief'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleResolved}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{call.resolved ? 'Reopen' : 'Mark Resolved'}</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete call record"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* AI Brief & Recommended Next Step */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Receptionist Summary
        </h3>
        <p className="text-sm leading-relaxed text-slate-800">{call.summary}</p>
        <p className="text-xs font-medium text-blue-700">
          Next step: {call.recommendedAction}
        </p>
      </div>

      {/* Structured Screening Q&A */}
      <div className="space-y-3 border-t border-slate-100 pt-5">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Customer Service Intake Answers
        </h3>
        {call.extractedAnswers.length === 0 ? (
          <p className="text-sm text-slate-500">No structured fields captured on this call.</p>
        ) : (
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
            {call.extractedAnswers.map((item, idx) => (
              <div
                key={`${item.questionLabel}-${idx}`}
                className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-3 sm:gap-4"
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

      {/* Verbatim Transcript */}
      <div className="space-y-3 border-t border-slate-100 pt-5">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500">
          Call Transcript
        </h3>
        <div className="space-y-3">
          {call.transcript.map((turn) => (
            <div key={turn.id} className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  {turn.speaker === 'bot' ? 'AI Receptionist' : 'Caller'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{turn.timestamp}</span>
              </div>
              <p className="text-sm leading-relaxed text-slate-800">{turn.text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
