import React, { useState } from 'react';
import {
  Check,
  ClipboardCopy,
  PhoneForwarded,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';

interface CarrierGuide {
  id: string;
  name: string;
  conditionalUnanswered: string;
  conditionalBusy: string;
  disableAll: string;
  notes: string;
}

const CARRIERS: CarrierGuide[] = [
  {
    id: 'att',
    name: 'AT&T',
    conditionalUnanswered: '*61*{NUMBER}#',
    conditionalBusy: '*67*{NUMBER}#',
    disableAll: '##004#',
    notes: 'Dial from your native Phone keypad to route missed calls when you do not pick up.',
  },
  {
    id: 'verizon',
    name: 'Verizon',
    conditionalUnanswered: '*71{NUMBER}',
    conditionalBusy: '*71{NUMBER}',
    disableAll: '*73',
    notes: 'Dial *71 followed by the 10-digit forwarding line and press Call.',
  },
  {
    id: 'tmobile',
    name: 'T-Mobile',
    conditionalUnanswered: '**61*{NUMBER}#',
    conditionalBusy: '**67*{NUMBER}#',
    disableAll: '##004#',
    notes: 'Supports separate codes for unanswered (**61*), busy (**67*), and unreachable (**62*).',
  },
  {
    id: 'intl',
    name: 'International GSM',
    conditionalUnanswered: '**61*{NUMBER}#',
    conditionalBusy: '**67*{NUMBER}#',
    disableAll: '##002#',
    notes: 'Standard 3GPP GSM conditional call forwarding MMI codes.',
  },
];

export const PhoneInstallView: React.FC = () => {
  const { isInstalled, isIOS } = usePWAInstall();
  const [selectedCarrier, setSelectedCarrier] = useState<string>('att');
  const [forwardingTarget, setForwardingTarget] = useState('5550199');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const carrier = CARRIERS.find((c) => c.id === selectedCarrier) ?? CARRIERS[0];
  const digits = forwardingTarget.replace(/\D/g, '') || '5550199';

  const formatCode = (pattern: string) => pattern.replace('{NUMBER}', digits);

  const copyText = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Download CallDesk to Your Phone
        </h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Install CallDesk directly to your home screen for one-tap screening, offline script access, and carrier forwarding setup.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Phone Installation Card */}
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-start gap-4">
            <img
              src="/pwa-192x192.png"
              alt="CallDesk App Icon"
              className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200"
            />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                CallDesk Mobile App
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Standalone PWA · Offline Ready · iOS & Android Compatible
              </p>
            </div>
          </div>

          <PWAInstallButton variant="card" />

          <div className="space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
            <div className="flex items-start gap-3">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <div>
                <div className="font-medium text-slate-900">
                  {isInstalled
                    ? 'Running in Installed App Mode'
                    : isIOS
                      ? 'iPhone / iPad (Safari)'
                      : 'Android (Chrome / Edge)'}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {isInstalled
                    ? 'CallDesk is installed on this device and opens without browser toolbars.'
                    : 'Open this URL on your phone in Safari (iOS) or Chrome (Android). Tap the install button above—or use Safari Share -> Add to Home Screen / Chrome Menu -> Install App.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <div className="font-medium text-slate-900">
                  How Phone Call Answering Works
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Mobile web apps cannot silently intercept cellular calls in the OS background without carrier routing. Use CallDesk in two ways: tap <strong>Live Mic Stream</strong> while answering on speakerphone/Bluetooth so Maya screens the caller live, or connect a VoIP/SIP bridge number via your carrier’s conditional forwarding codes below.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Carrier Conditional Call Forwarding Codes */}
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-start gap-3">
            <PhoneForwarded className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Carrier Call-Forwarding Codes
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Route unanswered or busy calls to your screening desk number automatically.
              </p>
            </div>
          </div>

          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:grid-cols-4"
            role="tablist"
          >
            {CARRIERS.map((c) => {
              const active = c.id === selectedCarrier;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCarrier(c.id)}
                  className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="forwarding-dest"
              className="block text-xs font-medium text-slate-600"
            >
              Your Screening / VoIP Destination Number
            </label>
            <input
              id="forwarding-dest"
              type="tel"
              value={forwardingTarget}
              onChange={(e) => setForwardingTarget(e.target.value)}
              placeholder="Enter 10-digit forwarding number"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {[
              {
                label: 'Forward When Unanswered',
                code: formatCode(carrier.conditionalUnanswered),
              },
              {
                label: 'Forward When Busy / Declined',
                code: formatCode(carrier.conditionalBusy),
              },
              {
                label: 'Turn Off Forwarding',
                code: carrier.disableAll,
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="text-xs text-slate-500">{row.label}</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                    {row.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(row.code)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {copiedCode === row.code ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-slate-500">
            {carrier.notes}
          </p>
        </div>
      </div>
    </div>
  );
};
