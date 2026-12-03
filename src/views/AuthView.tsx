import React, { useState } from 'react';
import { Lock, Wallet } from 'lucide-react';
import { apiRequest, setUserToken } from '../lib/api';
import type { UserProfile } from '../types';

interface AuthViewProps {
  onAuthenticated: (user: UserProfile) => void;
  onOpenAdmin: () => void;
}

export function AuthView({ onAuthenticated, onOpenAdmin }: AuthViewProps) {
  const [tab, setTab] = useState<'signin' | 'register' | 'reset'>('signin');

  // Sign In
  const [siEmail, setSiEmail] = useState('');
  const [siPassword, setSiPassword] = useState('');

  // Register
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Reset
  const [rstEmail, setRstEmail] = useState('');
  const [rstMsg, setRstMsg] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        authMode: 'none',
        body: JSON.stringify({ email: siEmail, password: siPassword }),
      });
      setUserToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        authMode: 'none',
        body: JSON.stringify({
          displayName: regName,
          email: regEmail,
          password: regPassword,
        }),
      });
      setUserToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRstMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-request', {
        method: 'POST',
        authMode: 'none',
        body: JSON.stringify({ email: rstEmail }),
      });
      setRstMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo', {
        method: 'POST',
        authMode: 'none',
      });
      setUserToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open sample ledger.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 gap-6 bg-[#F9F9FA] text-[#1A1C1D]">
      <div className="w-full max-w-md bg-white border border-[#CCC3D7] rounded p-6 flex flex-col gap-5">
        {/* Brand Header */}
        <header className="flex items-center justify-between border-b border-[#CCC3D7] pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-[#5300B7] text-white flex items-center justify-center">
              <Wallet className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <h1 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                RupeeLedger AI
              </h1>
              <span className="font-mono text-[12px] leading-4 text-[#4A4455]">
                Private INR Ledger
              </span>
            </div>
          </div>
          <Lock className="w-[18px] h-[18px] text-[#146C43]" aria-label="Encrypted session" />
        </header>

        {/* Auth Mode Tabs */}
        <div role="tablist" className="grid grid-cols-3 gap-1 p-1 rounded bg-[#F3F3F4]">
          {(
            [
              ['signin', 'Sign in'],
              ['register', 'Register'],
              ['reset', 'Reset'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => {
                setTab(key);
                setError(null);
              }}
              className={`py-1.5 rounded text-[12px] leading-4 font-medium transition-colors ${
                tab === key
                  ? 'bg-white border border-[#CCC3D7] text-[#1A1C1D]'
                  : 'text-[#4A4455]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="text-[12px] leading-4 text-[#BA1A1A] bg-[#FFDAD6] px-3 py-2 rounded">
            {error}
          </p>
        )}

        {/* Sign In Form */}
        {tab === 'signin' && (
          <form onSubmit={handleSignIn} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Email address</span>
              <input
                type="email"
                required
                placeholder="you@example.in"
                value={siEmail}
                onChange={(e) => setSiEmail(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Password</span>
              <input
                type="password"
                required
                placeholder="Enter your password"
                value={siPassword}
                onChange={(e) => setSiPassword(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] disabled:opacity-60 text-[14px] leading-5 font-semibold transition-colors"
            >
              {loading ? 'Signing in...' : 'Sign in to ledger'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoLogin}
              className="w-full py-2 rounded border border-[#CCC3D7] bg-white text-[#1A1C1D] hover:bg-[#F3F3F4] text-[13px] font-medium transition-colors"
            >
              Explore sample ledger (Riya Deshmukh)
            </button>
          </form>
        )}

        {/* Register Form */}
        {tab === 'register' && (
          <form onSubmit={handleRegister} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Display name</span>
              <input
                type="text"
                placeholder="e.g., Aarav Kulkarni"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Email address</span>
              <input
                type="email"
                required
                placeholder="you@example.in"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Create password</span>
              <input
                type="password"
                required
                minLength={10}
                placeholder="Minimum 10 characters"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] disabled:opacity-60 text-[14px] leading-5 font-semibold transition-colors"
            >
              {loading ? 'Provisioning...' : 'Create private account'}
            </button>
          </form>
        )}

        {/* Reset Form */}
        {tab === 'reset' && (
          <form onSubmit={handleReset} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Account email</span>
              <input
                type="email"
                required
                placeholder="you@example.in"
                value={rstEmail}
                onChange={(e) => setRstEmail(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] disabled:opacity-60 text-[14px] leading-5 font-semibold transition-colors"
            >
              Send single-use reset link
            </button>
            {rstMsg && <p className="text-[12px] leading-4 text-[#146C43]">{rstMsg}</p>}
          </form>
        )}

        <footer className="pt-3 border-t border-[#CCC3D7] flex items-center justify-between gap-2">
          <span className="text-[12px] leading-4 text-[#4A4455]">Isolated tenant · INR default</span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="text-[11px] leading-3.5 font-medium text-[#5300B7] hover:underline"
          >
            Admin portal
          </button>
        </footer>
      </div>
    </main>
  );
}
