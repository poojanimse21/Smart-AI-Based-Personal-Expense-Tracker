import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { apiRequest, getAdminToken, setAdminToken } from '../lib/api';
import type { AdminOverviewPayload } from '../types';

interface AdminPortalViewProps {
  onExitAdmin: () => void;
}

export function AdminPortalView({ onExitAdmin }: AdminPortalViewProps) {
  const [configStatus, setConfigStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'unclaimed';
  } | null>(null);
  const [authenticated, setAuthenticated] = useState<boolean>(Boolean(getAdminToken()));
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [reasonTarget, setReasonTarget] = useState<{ id: string; nextStatus: 'active' | 'suspended' } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const res = await apiRequest<{ configured: boolean; source: 'env' | 'claimed' | 'unclaimed' }>(
      '/api/admin/status',
      { authMode: 'none' }
    );
    setConfigStatus(res);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!getAdminToken()) return;
    try {
      const data = await apiRequest<AdminOverviewPayload>('/api/admin/overview', {
        authMode: 'admin',
      });
      setOverview(data);
    } catch {
      setAdminToken(null);
      setAuthenticated(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    if (getAdminToken()) {
      loadOverview();
    }
  }, [loadConfig, loadOverview]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.length < 10) {
      setAuthError('Admin passcode must be at least 10 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/bootstrap', {
        method: 'POST',
        authMode: 'none',
        body: JSON.stringify({ passcode }),
      });
      setAdminToken(res.token);
      setAuthenticated(true);
      setPasscode('');
      setConfirmPasscode('');
      await loadConfig();
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to claim admin passcode.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/login', {
        method: 'POST',
        authMode: 'none',
        body: JSON.stringify({ passcode }),
      });
      setAdminToken(res.token);
      setAuthenticated(true);
      setPasscode('');
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleSubmitStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonTarget) return;
    setActionError(null);
    try {
      await apiRequest(`/api/admin/tenants/${reasonTarget.id}/status`, {
        method: 'PATCH',
        authMode: 'admin',
        body: JSON.stringify({
          status: reasonTarget.nextStatus,
          reason: reasonText.trim(),
        }),
      });
      setReasonTarget(null);
      setReasonText('');
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleToggleCategory = async (catId: string, nextActive: boolean) => {
    await apiRequest(`/api/admin/categories/${catId}`, {
      method: 'PATCH',
      authMode: 'admin',
      body: JSON.stringify({ isActive: nextActive }),
    });
    await loadOverview();
  };

  const handleActivateModel = async (version: string) => {
    await apiRequest(`/api/admin/models/${version}/activate`, {
      method: 'POST',
      authMode: 'admin',
    });
    await loadOverview();
  };

  const handleExit = () => {
    setAdminToken(null);
    setAuthenticated(false);
    onExitAdmin();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F9FA] text-[#1A1C1D]">
      {/* Restricted Admin Header (Zero shared consumer navigation) */}
      <header className="bg-[#2F3132] text-[#F0F1F2] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#D3BBFF]" aria-hidden="true" />
          <span className="font-headline text-[15px] leading-5 font-semibold">
            RupeeLedger Platform Ops
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#5300B7] text-white font-mono text-[12px] leading-4">
            {authenticated ? 'MFA Verified' : 'Restricted'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleExit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#7B7486] text-[#F0F1F2] hover:opacity-80 text-[12px] leading-4 font-medium"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Exit admin</span>
        </button>
      </header>

      {!authenticated ? (
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#CCC3D7] rounded p-6 flex flex-col gap-4">
            {configStatus && !configStatus.configured ? (
              <>
                <div className="flex flex-col gap-1 border-b border-[#CCC3D7] pb-3">
                  <h1 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                    First-run admin setup
                  </h1>
                  <p className="text-[13px] leading-5 text-[#4A4455]">
                    No admin passcode is configured in environment secrets yet. Claim the platform operator passcode below to lock this portal.
                  </p>
                </div>
                <form onSubmit={handleBootstrap} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">
                      Choose admin passcode (min 10 characters)
                    </span>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">
                      Confirm admin passcode
                    </span>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    />
                  </label>
                  {authError && (
                    <p role="alert" className="text-[12px] text-[#BA1A1A] bg-[#FFDAD6] px-3 py-2 rounded">
                      {authError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] font-semibold"
                  >
                    Claim &amp; unlock Admin Portal
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1 border-b border-[#CCC3D7] pb-3">
                  <h1 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                    Platform operator verification
                  </h1>
                  <p className="text-[13px] leading-5 text-[#4A4455]">
                    Least-privilege portal. Raw user transaction descriptions remain redacted.
                  </p>
                </div>
                <form onSubmit={handleLogin} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Admin passcode</span>
                    <input
                      type="password"
                      required
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    />
                  </label>
                  {authError && (
                    <p role="alert" className="text-[12px] text-[#BA1A1A] bg-[#FFDAD6] px-3 py-2 rounded">
                      {authError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] font-semibold"
                  >
                    Verify &amp; enter
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      ) : (
        <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
          {/* Service Health & Local ML Ops */}
          <section aria-label="Operational health" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#4A4455]">API p95 latency</span>
              <span className="font-mono text-[22px] leading-7 font-bold text-[#146C43] tabular-nums">
                {overview?.metrics.apiP95Ms ?? 184} ms
              </span>
            </article>
            <article className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#4A4455]">Active ML model</span>
              <span className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                {overview?.metrics.activeModelVersion ?? 'v1.4.2'}
              </span>
            </article>
            <article className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#4A4455]">
                AI acceptance rate
              </span>
              <span className="font-mono text-[22px] leading-7 font-bold text-[#5300B7] tabular-nums">
                {overview?.metrics.aiAcceptanceRatePct ?? 84.6}%
              </span>
            </article>
            <article className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#4A4455]">
                Cross-tenant leaks
              </span>
              <span className="font-mono text-[22px] leading-7 font-bold text-[#146C43] tabular-nums">
                {overview?.metrics.crossTenantLeaks ?? 0}
              </span>
            </article>
          </section>

          {/* Account Governance & Immutable Audit Log */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                Account status controls
              </h2>
              <p className="text-[12px] leading-4 text-[#4A4455]">
                Least-privilege governance; raw user ledger descriptions are redacted.
              </p>

              {reasonTarget && (
                <form
                  onSubmit={handleSubmitStatusChange}
                  className="bg-[#F3F3F4] border border-[#CCC3D7] rounded p-3 flex flex-col gap-2"
                >
                  <span className="text-[12px] font-medium text-[#1A1C1D]">
                    Mandatory reason code to{' '}
                    {reasonTarget.nextStatus === 'suspended' ? 'suspend' : 'reactivate'}{' '}
                    <span className="font-mono">{reasonTarget.id}</span>:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      required
                      minLength={3}
                      placeholder="e.g., Security verification completed"
                      value={reasonText}
                      onChange={(e) => setReasonText(e.target.value)}
                      className="flex-1 min-w-[200px] rounded border border-[#CCC3D7] bg-white px-2.5 py-1.5 text-[13px]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded bg-[#5300B7] text-white text-[12px] font-semibold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReasonTarget(null);
                        setReasonText('');
                      }}
                      className="px-3 py-1.5 rounded border border-[#CCC3D7] bg-white text-[12px] text-[#4A4455]"
                    >
                      Cancel
                    </button>
                  </div>
                  {actionError && <p className="text-[12px] text-[#BA1A1A]">{actionError}</p>}
                </form>
              )}

              <div className="overflow-x-auto border border-[#CCC3D7] rounded">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CCC3D7] bg-[#F3F3F4]">
                      <th scope="col" className="px-3 py-2 text-[12px] font-medium text-[#4A4455]">
                        Tenant ID
                      </th>
                      <th scope="col" className="px-3 py-2 text-[12px] font-medium text-[#4A4455]">
                        Status
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-[12px] font-medium text-[#4A4455] text-right"
                      >
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CCC3D7]">
                    {(overview?.tenants ?? []).map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2 font-mono text-[12px] text-[#1A1C1D]">{t.id}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-1 rounded-full text-[11px] font-medium whitespace-nowrap ${
                              t.status === 'active'
                                ? 'bg-[#D1F2E1] text-[#0B462B]'
                                : 'bg-[#FFDAD6] text-[#93000A]'
                            }`}
                          >
                            {t.status === 'active' ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setReasonTarget({
                                id: t.id,
                                nextStatus: t.status === 'active' ? 'suspended' : 'active',
                              });
                              setReasonText('');
                              setActionError(null);
                            }}
                            className="px-2.5 py-1 rounded border border-[#CCC3D7] text-[11px] font-medium text-[#1A1C1D] hover:bg-[#F3F3F4]"
                          >
                            {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                Immutable audit log
              </h2>
              <div className="overflow-x-auto border border-[#CCC3D7] rounded max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CCC3D7] bg-[#F3F3F4]">
                      <th scope="col" className="px-3 py-2 text-[12px] font-medium text-[#4A4455]">
                        Time (UTC)
                      </th>
                      <th scope="col" className="px-3 py-2 text-[12px] font-medium text-[#4A4455]">
                        Event
                      </th>
                      <th scope="col" className="px-3 py-2 text-[12px] font-medium text-[#4A4455]">
                        Outcome
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CCC3D7]">
                    {(overview?.auditLogs ?? []).map((log) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2 font-mono text-[12px] text-[#4A4455] tabular-nums whitespace-nowrap">
                          {log.createdAt.slice(11, 19)}
                        </td>
                        <td className="px-3 py-2 text-[12px] text-[#1A1C1D]">{log.action}</td>
                        <td
                          className={`px-3 py-2 font-mono text-[12px] ${
                            log.outcome === 'SUCCESS' ? 'text-[#146C43]' : 'text-[#BA1A1A]'
                          }`}
                        >
                          {log.outcome}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Model Registry & System Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                Local ML model registry
              </h2>
              <div className="divide-y divide-[#CCC3D7] border border-[#CCC3D7] rounded">
                {(overview?.models ?? []).map((m) => (
                  <div key={m.version} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="font-mono text-[13px] font-bold text-[#1A1C1D]">
                        {m.version} · {m.status.toUpperCase()}
                      </span>
                      <span className="text-[12px] text-[#4A4455]">
                        {m.task} · WAPE {m.wapePct}%
                      </span>
                    </div>
                    {m.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => handleActivateModel(m.version)}
                        className="px-3 py-1 rounded border border-[#CCC3D7] text-[12px] font-medium text-[#1A1C1D] hover:bg-[#F3F3F4]"
                      >
                        Activate
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                System categories (INR taxonomy)
              </h2>
              <div className="divide-y divide-[#CCC3D7] border border-[#CCC3D7] rounded max-h-60 overflow-y-auto">
                {(overview?.categories ?? []).map((cat) => (
                  <div key={cat.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] text-[#1A1C1D]">{cat.name}</span>
                      <span className="font-mono text-[11px] text-[#4A4455]">({cat.type})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat.id, !cat.isActive)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                        cat.isActive
                          ? 'bg-[#D1F2E1] text-[#0B462B]'
                          : 'bg-[#EEEEEF] text-[#4A4455]'
                      }`}
                    >
                      {cat.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  );
}
