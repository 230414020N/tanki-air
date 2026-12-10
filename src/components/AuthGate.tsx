import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useIoT } from '../context/IoTContext.tsx';

interface AuthGateProps {
  areaLabel: string;
  children: ReactNode;
}

export function AuthGate({ areaLabel, children }: AuthGateProps) {
  const { authStatus, login, setupAdminPassword } = useIoT();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (authStatus.authenticated) {
    return <>{children}</>;
  }

  const isSetup = authStatus.needsSetup;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 6) {
        setError('Operator password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await setupAdminPassword(password);
      } else {
        await login(password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto my-8 rounded-xl bg-[#0B1221] border border-slate-800 p-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
          {isSetup ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
        </div>
        <div>
          <h2 className="text-lg font-semibold text-white">
            {isSetup ? 'Initialize Operator Access' : `Sign In for ${areaLabel}`}
          </h2>
          <p className="text-xs text-slate-400">
            {isSetup
              ? 'Claim an operator password to protect remote ESP32 commands and ThingSpeak API keys.'
              : 'Authentication is required to dispatch hardware commands or modify ThingSpeak credentials.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            {isSetup ? 'Create Operator Password' : 'Operator Passcode'}
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter at least 6 characters"
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            required
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B16] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
          />
        </div>

        {isSetup && (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Confirm Operator Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              autoComplete="new-password"
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B16] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          {submitting
            ? 'Verifying...'
            : isSetup
              ? 'Save Password & Unlock'
              : 'Unlock Protected Controls'}
        </button>

        <div className="flex items-start gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Session tokens stay strictly in memory and ThingSpeak Write API keys are never exposed to the browser.
          </span>
        </div>
      </form>
    </div>
  );
}
