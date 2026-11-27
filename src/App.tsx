import { useEffect, useState } from 'react';
import {
  FileText,
  Inbox,
  PhoneCall,
  Smartphone,
} from 'lucide-react';
import { BotScriptView } from './components/BotScriptView';
import { CallsInboxView } from './components/CallsInboxView';
import { LiveCallDeskView } from './components/LiveCallDeskView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PhoneInstallView } from './components/PhoneInstallView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { DEFAULT_BOT_CONFIG, INITIAL_CALL_RECORDS } from './data/defaults';
import { usePWAInstall } from './hooks/usePWAInstall';
import type { BotConfig, CallRecord } from './types';

type TabKey = 'calls' | 'desk' | 'script' | 'install';

const CONFIG_STORAGE_KEY = 'calldesk_bot_config_v1';
const CALLS_STORAGE_KEY = 'calldesk_calls_v1';

function loadStoredConfig(): BotConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as BotConfig;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_BOT_CONFIG;
}

function loadStoredCalls(): CallRecord[] {
  try {
    const raw = localStorage.getItem(CALLS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CallRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return INITIAL_CALL_RECORDS;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('desk');
  const [botConfig, setBotConfig] = useState<BotConfig>(loadStoredConfig);
  const [calls, setCalls] = useState<CallRecord[]>(loadStoredCalls);
  const { isInstalled } = usePWAInstall();

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(botConfig));
    } catch {
      // ignore storage quota errors
    }
  }, [botConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(CALLS_STORAGE_KEY, JSON.stringify(calls));
    } catch {
      // ignore storage quota errors
    }
  }, [calls]);

  const handleCallSaved = (record: CallRecord) => {
    setCalls((prev) => [record, ...prev]);
  };

  const handleToggleResolved = (id: string) => {
    setCalls((prev) =>
      prev.map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c))
    );
  };

  const handleDeleteCall = (id: string) => {
    setCalls((prev) => prev.filter((c) => c.id !== id));
  };

  const navItems: Array<{ key: TabKey; label: string; mobileLabel: string; icon: typeof Inbox }> = [
    { key: 'desk', label: 'Answer Desk', mobileLabel: 'Answer', icon: PhoneCall },
    { key: 'calls', label: 'Calls Inbox', mobileLabel: 'Calls', icon: Inbox },
    { key: 'script', label: 'Bot Script', mobileLabel: 'Questions', icon: FileText },
    { key: 'install', label: 'Phone App', mobileLabel: 'Phone App', icon: Smartphone },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 pb-24 md:pb-12">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('desk')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CallDesk
          </button>

          {/* Zone 2: Desktop Single-Line Navigation */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-blue-700 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {isInstalled ? (
              <button
                type="button"
                onClick={() => setActiveTab('desk')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                <span>Answer Call</span>
              </button>
            ) : (
              <PWAInstallButton
                variant="header"
                onOpenPhoneSetup={() => setActiveTab('install')}
              />
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        {activeTab === 'desk' && (
          <LiveCallDeskView
            config={botConfig}
            onCallSaved={handleCallSaved}
            onViewCallInbox={() => setActiveTab('calls')}
          />
        )}
        {activeTab === 'calls' && (
          <CallsInboxView
            calls={calls}
            onToggleResolved={handleToggleResolved}
            onDeleteCall={handleDeleteCall}
            onStartNewCall={() => setActiveTab('desk')}
          />
        )}
        {activeTab === 'script' && (
          <BotScriptView config={botConfig} onChange={setBotConfig} />
        )}
        {activeTab === 'install' && <PhoneInstallView />}
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-[22px] w-[22px] shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
