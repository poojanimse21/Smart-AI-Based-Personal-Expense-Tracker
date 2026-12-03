import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { UserProfile } from '../types';

interface ProfilePrivacyViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onSignOut: () => void;
}

export function ProfilePrivacyView({ user, onUserUpdated, onSignOut }: ProfilePrivacyViewProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [notifBudgetAlerts, setNotifBudgetAlerts] = useState(user.notifBudgetAlerts);
  const [notifWeeklySummary, setNotifWeeklySummary] = useState(user.notifWeeklySummary);
  const [saving, setSaving] = useState(false);

  const [reauthAction, setReauthAction] = useState<'export' | 'delete' | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          notifBudgetAlerts,
          notifWeeklySummary,
        }),
      });
      onUserUpdated(res.user);
      setStatusMsg('Profile and notification preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const executeExport = async (password?: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/privacy/export', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rupeeledger-account-export-${user.id}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setReauthAction(null);
      setReauthPassword('');
      setStatusMsg('Authenticated export complete. Your JSON archive has been downloaded.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export verification failed.');
    }
  };

  const executeDelete = async (password: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest('/api/privacy/delete', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      onSignOut();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
    }
  };

  return (
    <>
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            Profile &amp; Privacy
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Account preferences, notification controls, and data ownership
          </p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-3 py-2 rounded border border-[#CCC3D7] bg-white text-[#1A1C1D] hover:bg-[#F3F3F4] text-[12px] leading-4 font-medium whitespace-nowrap shrink-0"
        >
          <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </header>

      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-3xl w-full">
        {/* Profile & Financial Preferences */}
        <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-4">
          <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
            Account preferences
          </h2>
          <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Display name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">
                  Currency &amp; timezone
                </span>
                <input
                  type="text"
                  value={`${user.currency} (₹) · ${user.timezone} (IST)`}
                  disabled
                  className="rounded border border-[#CCC3D7] bg-[#F3F3F4] px-3 py-2 font-mono text-[12px] leading-4 text-[#4A4455]"
                />
              </label>
            </div>

            <div className="border-t border-[#CCC3D7] pt-3 flex flex-col gap-2">
              <span className="text-[12px] font-medium text-[#1A1C1D]">Notification preferences</span>
              <label className="flex items-center gap-2 text-[13px] text-[#1A1C1D]">
                <input
                  type="checkbox"
                  checked={notifBudgetAlerts}
                  onChange={(e) => setNotifBudgetAlerts(e.target.checked)}
                  className="rounded border-[#CCC3D7] text-[#5300B7]"
                />
                <span>Budget threshold alerts (85% &amp; overrun)</span>
              </label>
              <label className="flex items-center gap-2 text-[13px] text-[#1A1C1D]">
                <input
                  type="checkbox"
                  checked={notifWeeklySummary}
                  onChange={(e) => setNotifWeeklySummary(e.target.checked)}
                  className="rounded border-[#CCC3D7] text-[#5300B7]"
                />
                <span>Monthly summary &amp; recurring reminders (opt-in)</span>
              </label>
            </div>

            <div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[13px] font-semibold"
              >
                {saving ? 'Saving...' : 'Save preferences'}
              </button>
            </div>
          </form>
        </section>

        {/* Data Ownership & Deletion */}
        <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-4">
          <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
            Privacy &amp; data control
          </h2>
          <p className="text-[14px] leading-5 text-[#4A4455]">
            Your ledger is isolated per tenant ({user.id}). Export your complete transaction history or request permanent account deletion.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#CCC3D7]">
            <button
              type="button"
              onClick={() => {
                if (user.isDemo) {
                  executeExport();
                } else {
                  setReauthAction('export');
                  setErrorMsg(null);
                }
              }}
              className="px-4 py-2 rounded border border-[#CCC3D7] bg-white text-[#1A1C1D] hover:bg-[#F3F3F4] text-[14px] leading-5 font-semibold"
            >
              Export account data
            </button>
            <button
              type="button"
              onClick={() => {
                setReauthAction('delete');
                setErrorMsg(null);
              }}
              className="px-4 py-2 rounded bg-[#BA1A1A] text-white hover:opacity-90 text-[14px] leading-5 font-semibold"
            >
              Request account deletion
            </button>
          </div>

          {reauthAction && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (reauthAction === 'export') executeExport(reauthPassword);
                if (reauthAction === 'delete') executeDelete(reauthPassword);
              }}
              className="bg-[#F3F3F4] border border-[#CCC3D7] rounded p-3 flex flex-col gap-2"
            >
              <span className="text-[13px] font-medium text-[#1A1C1D]">
                {reauthAction === 'delete'
                  ? 'Re-enter your password to permanently purge your account and all transactions:'
                  : 'Re-enter your password to verify account export:'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  required
                  placeholder="Current password"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  className="flex-1 min-w-[200px] rounded border border-[#CCC3D7] bg-white px-3 py-1.5 text-[14px]"
                />
                <button
                  type="submit"
                  className={`px-3 py-1.5 rounded text-white text-[13px] font-semibold ${
                    reauthAction === 'delete' ? 'bg-[#BA1A1A]' : 'bg-[#5300B7]'
                  }`}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReauthAction(null);
                    setReauthPassword('');
                  }}
                  className="px-3 py-1.5 rounded border border-[#CCC3D7] bg-white text-[13px] text-[#4A4455]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {statusMsg && <p className="text-[12px] leading-4 text-[#146C43]">{statusMsg}</p>}
          {errorMsg && <p className="text-[12px] leading-4 text-[#BA1A1A]">{errorMsg}</p>}
        </section>
      </main>
    </>
  );
}
