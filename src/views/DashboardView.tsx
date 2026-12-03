import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Landmark,
  PiggyBank,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateIST, formatINR, formatPeriodLabel } from '../lib/format';
import type {
  AISuggestionResult,
  CategoryItem,
  DashboardPayload,
  ScreenKey,
  TransactionRecord,
  TransactionType,
} from '../types';

interface DashboardViewProps {
  period: string;
  onPeriodChange: (period: string) => void;
  data: DashboardPayload | null;
  loading: boolean;
  categories: CategoryItem[];
  onRefresh: () => Promise<void>;
  onNavigate: (screen: ScreenKey) => void;
  onOpenEditTx: (tx: TransactionRecord) => void;
  quickFocusSignal: number;
}

const BAR_COLORS = [
  'bg-[#5300B7]',
  'bg-[#6D28D9]',
  'bg-[#BA1A1A]',
  'bg-[#805600]',
  'bg-[#7B7486]',
  'bg-[#146C43]',
];

export function DashboardView({
  period,
  onPeriodChange,
  data,
  loading,
  categories,
  onRefresh,
  onNavigate,
  onOpenEditTx,
  quickFocusSignal,
}: DashboardViewProps) {
  const [activeTab, setActiveTab] = useState<'categories' | 'trends' | 'forecast'>('categories');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  // Quick Add state
  const [qaType, setQaType] = useState<TransactionType>('expense');
  const [qaAmount, setQaAmount] = useState('');
  const [qaDesc, setQaDesc] = useState('');
  const [qaCategory, setQaCategory] = useState('Groceries');
  const [qaManualOverride, setQaManualOverride] = useState(false);
  const [qaSuggestion, setQaSuggestion] = useState<AISuggestionResult | null>(null);
  const [qaSubmitting, setQaSubmitting] = useState(false);
  const [qaFeedback, setQaFeedback] = useState<string | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaIdemKey, setQaIdemKey] = useState<string>(() => crypto.randomUUID());

  const qaAmountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quickFocusSignal > 0 && qaAmountRef.current) {
      qaAmountRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      qaAmountRef.current.focus();
    }
  }, [quickFocusSignal]);

  // Live debounced local AI suggestion for Quick Add
  useEffect(() => {
    if (qaManualOverride) return;
    const trimmed = qaDesc.trim();
    if (trimmed.length < 2) {
      setQaSuggestion(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<AISuggestionResult>('/api/ai/suggest-category', {
          method: 'POST',
          body: JSON.stringify({ description: trimmed, type: qaType }),
        });
        setQaSuggestion(res);
        if (!res.isLowConfidence && res.suggestedCategory) {
          setQaCategory(res.suggestedCategory);
        }
      } catch {
        setQaSuggestion(null);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [qaDesc, qaType, qaManualOverride]);

  const handleQaTypeChange = (nextType: TransactionType) => {
    setQaType(nextType);
    setQaManualOverride(false);
    const first = categories.find((c) => c.type === nextType);
    if (first) setQaCategory(first.name);
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQaError(null);
    setQaFeedback(null);
    const numAmt = Number(qaAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setQaError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!qaDesc.trim()) {
      setQaError('Enter a transaction description.');
      return;
    }

    setQaSubmitting(true);
    try {
      const dateIst = period === '2026-12' ? '2026-12-02' : `${period}-15`;
      await apiRequest('/api/transactions', {
        method: 'POST',
        headers: { 'Idempotency-Key': qaIdemKey },
        body: JSON.stringify({
          type: qaType,
          amount: numAmt,
          dateIst,
          description: qaDesc.trim(),
          categoryName: qaCategory,
          paymentMethod: qaType === 'income' ? 'IMPS' : 'UPI',
          aiSuggestedCategory: qaSuggestion?.suggestedCategory ?? null,
          aiConfidence: qaSuggestion?.confidence ?? null,
          aiModelVersion: qaSuggestion?.modelVersion ?? 'v1.4.2',
        }),
      });
      setQaAmount('');
      setQaDesc('');
      setQaManualOverride(false);
      setQaSuggestion(null);
      setQaIdemKey(crypto.randomUUID());
      setQaFeedback('Transaction saved to verified ledger.');
      await onRefresh();
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setQaSubmitting(false);
    }
  };

  const handleRateRecommendation = async (id: string, status: 'helpful' | 'dismissed') => {
    try {
      await apiRequest(`/api/insights/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } catch {
      // ignore transient error
    }
  };

  const handleDeleteTx = async (id: string) => {
    try {
      await apiRequest(`/api/transactions/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const unreadNotifications = (data?.notifications ?? []).filter((n) => !n.isRead);
  const filteredRecent = (data?.recentTransactions ?? []).filter((tx) => {
    const matchesType = typeFilter === 'all' || tx.type === typeFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      tx.description.toLowerCase().includes(q) ||
      tx.categoryName.toLowerCase().includes(q);
    return matchesType && matchesQ;
  });

  const maxTrendVal = Math.max(
    10000,
    ...(data?.sixMonthTrend ?? []).flatMap((m) => [m.incomePaise, m.expensePaise])
  );

  const primaryTip = data?.recommendations?.[0] ?? null;
  const qaCategories = categories.filter((c) => c.type === qaType);
  const isEmptyLedger =
    data &&
    data.incomePaise === 0 &&
    data.expensePaise === 0 &&
    data.recentTransactions.length === 0;

  return (
    <>
      {/* Desktop Workspace Header */}
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            Dashboard
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Verified personal ledger · IST (Asia/Kolkata)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <span className="sr-only">Select billing period</span>
            <select
              aria-label="Select billing period"
              value={period}
              onChange={(e) => onPeriodChange(e.target.value)}
              className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[12px] leading-4 font-medium text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
            >
              {(data?.availablePeriods ?? ['2026-12', '2026-11', '2026-10']).map((p) => (
                <option key={p} value={p}>
                  {formatPeriodLabel(p)} {p === '2026-12' ? '(Current)' : ''}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => {
              if (qaAmountRef.current) {
                qaAmountRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
                qaAmountRef.current.focus();
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] leading-5 font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Add transaction</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
        {unreadNotifications.length > 0 && (
          <div className="rounded border border-[#CCC3D7] bg-[#FFEEDB] text-[#614000] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] leading-5">
              <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{unreadNotifications[0].message}</span>
            </div>
            <button
              type="button"
              onClick={handleMarkNotificationsRead}
              className="text-[12px] font-semibold underline hover:opacity-80 whitespace-nowrap"
            >
              Acknowledge
            </button>
          </div>
        )}

        {isEmptyLedger && (
          <section className="bg-white border border-[#CCC3D7] rounded p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                Your private INR ledger is ready
              </h2>
              <p className="text-[14px] leading-5 text-[#4A4455]">
                No transactions recorded for {formatPeriodLabel(period)} yet. Use Quick add on the right to log your first income or expense—totals and budgets update immediately without fabricated numbers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => qaAmountRef.current?.focus()}
              className="px-4 py-2 rounded bg-[#5300B7] text-white text-[13px] font-semibold whitespace-nowrap shrink-0"
            >
              Log first entry
            </button>
          </section>
        )}

        {/* 4-KPI Position Strip */}
        <section aria-label="Monthly financial position" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          <article className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] leading-4 font-medium text-[#4A4455]">Income</h2>
              <ArrowDownLeft className="w-[18px] h-[18px] text-[#146C43]" aria-hidden="true" />
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                {loading || !data ? '—' : formatINR(data.incomePaise)}
              </p>
              <span className="text-[12px] leading-4 text-[#4A4455]">Verified salary &amp; credits</span>
            </div>
          </article>

          <article className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] leading-4 font-medium text-[#4A4455]">Expenses</h2>
              <ArrowUpRight className="w-[18px] h-[18px] text-[#BA1A1A]" aria-hidden="true" />
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                {loading || !data ? '—' : formatINR(data.expensePaise)}
              </p>
              <span
                className={`font-mono text-[12px] leading-4 tabular-nums ${
                  data?.expenseDeltaPct !== null && (data?.expenseDeltaPct ?? 0) <= 0
                    ? 'text-[#146C43]'
                    : 'text-[#4A4455]'
                }`}
              >
                {data?.expenseDeltaPct !== null && data?.expenseDeltaPct !== undefined
                  ? `${data.expenseDeltaPct > 0 ? '+' : ''}${data.expenseDeltaPct}% vs ${data.prevPeriodLabel}`
                  : 'No prior month baseline'}
              </span>
            </div>
          </article>

          <article className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] leading-4 font-medium text-[#4A4455]">Available balance</h2>
              <Landmark className="w-[18px] h-[18px] text-[#5300B7]" aria-hidden="true" />
            </header>
            <div className="flex flex-col gap-1">
              <p
                className={`font-mono text-[22px] leading-7 font-bold tabular-nums ${
                  data && data.balancePaise < 0 ? 'text-[#BA1A1A]' : 'text-[#1A1C1D]'
                }`}
              >
                {loading || !data ? '—' : formatINR(data.balancePaise)}
              </p>
              <span className="text-[12px] leading-4 text-[#4A4455]">Income minus expenses</span>
            </div>
          </article>

          <article className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] leading-4 font-medium text-[#4A4455]">Monthly savings</h2>
              <PiggyBank className="w-[18px] h-[18px] text-[#805600]" aria-hidden="true" />
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-mono text-[22px] leading-7 font-bold text-[#146C43] tabular-nums">
                {loading || !data ? '—' : `${data.savingsRatePct.toFixed(1)}%`}
              </p>
              <span className="text-[12px] leading-4 text-[#4A4455]">Target ≥ 25% of income</span>
            </div>
          </article>
        </section>

        {/* Command Summary Grid: Main Canvas (8 cols) + Right Rail (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Main Column (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-6 min-w-0">
            {/* Tabbed Analytics & AI Forecast Panel */}
            <section aria-label="Spending analytics and AI forecast" className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CCC3D7] pb-3">
                <div role="tablist" aria-label="Analytics views" className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'categories'}
                    onClick={() => setActiveTab('categories')}
                    className={`px-3 py-1.5 rounded text-[12px] leading-4 font-medium transition-colors whitespace-nowrap ${
                      activeTab === 'categories'
                        ? 'bg-[#5300B7] text-white'
                        : 'text-[#4A4455] hover:bg-[#F3F3F4]'
                    }`}
                  >
                    Category breakdown
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'trends'}
                    onClick={() => setActiveTab('trends')}
                    className={`px-3 py-1.5 rounded text-[12px] leading-4 font-medium transition-colors whitespace-nowrap ${
                      activeTab === 'trends'
                        ? 'bg-[#5300B7] text-white'
                        : 'text-[#4A4455] hover:bg-[#F3F3F4]'
                    }`}
                  >
                    Monthly trend
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'forecast'}
                    onClick={() => setActiveTab('forecast')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded text-[12px] leading-4 font-medium transition-colors whitespace-nowrap ${
                      activeTab === 'forecast'
                        ? 'bg-[#5300B7] text-white'
                        : 'text-[#4A4455] hover:bg-[#F3F3F4]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>AI forecast (Est.)</span>
                  </button>
                </div>
                <span className="font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums">
                  Updated 03 Dec 2026
                </span>
              </div>

              {activeTab === 'categories' && (
                <div role="tabpanel" className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                      Category distribution
                    </h3>
                    <span className="font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums">
                      Total: {data ? formatINR(data.expensePaise) : '₹0.00'}
                    </span>
                  </div>

                  {!data || data.categoryBreakdown.length === 0 ? (
                    <p className="text-[14px] text-[#4A4455] py-4">
                      No expense entries recorded for {formatPeriodLabel(period)} yet.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {data.categoryBreakdown.map((item, idx) => {
                        const isOver =
                          data.budget.categoryLimits.find((c) => c.categoryName === item.categoryName)
                            ?.status === 'over';
                        const barColor = isOver
                          ? 'bg-[#BA1A1A]'
                          : BAR_COLORS[idx % BAR_COLORS.length];
                        return (
                          <div key={item.categoryName} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[14px] leading-5 text-[#1A1C1D]">
                                {item.categoryName}
                              </span>
                              <span
                                className={`font-mono text-[12px] leading-4 tabular-nums ${
                                  isOver ? 'text-[#BA1A1A]' : 'text-[#1A1C1D]'
                                }`}
                              >
                                {formatINR(item.amountPaise)} ({item.percentage.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-xs bg-[#EEEEEF] overflow-hidden">
                              <div
                                className={`h-full ${barColor}`}
                                style={{ width: `${Math.min(100, item.percentage)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'trends' && (
                <div role="tabpanel" className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                      6-month cash flow (INR)
                    </h3>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 text-[11px] leading-3.5 font-medium text-[#4A4455]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#5300B7] inline-block" /> Income
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] leading-3.5 font-medium text-[#4A4455]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#FEB63C] inline-block" /> Expenses
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-6 gap-3 items-end h-44 pt-4 border-b border-[#CCC3D7] pb-2">
                    {(data?.sixMonthTrend ?? []).map((m) => {
                      const incPct = Math.round((m.incomePaise / maxTrendVal) * 100);
                      const expPct = Math.round((m.expensePaise / maxTrendVal) * 100);
                      const isCur = m.month === period;
                      return (
                        <div
                          key={m.month}
                          onMouseEnter={() => setHoveredMonth(m.month)}
                          onMouseLeave={() => setHoveredMonth(null)}
                          className="flex flex-col items-center gap-1 h-full justify-end relative"
                        >
                          {hoveredMonth === m.month && (
                            <div className="absolute -top-2 z-10 bg-[#2F3132] text-[#F0F1F2] px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap">
                              +{formatINR(m.incomePaise, { showDecimals: false })} / -
                              {formatINR(m.expensePaise, { showDecimals: false })}
                            </div>
                          )}
                          <div className="w-full flex items-end justify-center gap-1.5 h-32">
                            <div
                              className="w-3.5 bg-[#5300B7] rounded-t-xs transition-opacity"
                              style={{ height: `${Math.max(4, incPct)}%` }}
                              title={`Income: ${formatINR(m.incomePaise)}`}
                            />
                            <div
                              className="w-3.5 bg-[#FEB63C] rounded-t-xs transition-opacity"
                              style={{ height: `${Math.max(4, expPct)}%` }}
                              title={`Expenses: ${formatINR(m.expensePaise)}`}
                            />
                          </div>
                          <span
                            className={`font-mono text-[12px] leading-4 ${
                              isCur ? 'text-[#1A1C1D] font-bold' : 'text-[#4A4455]'
                            }`}
                          >
                            {m.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'forecast' && (
                <div role="tabpanel" className="flex flex-col gap-3">
                  <article className="bg-[#F3F3F4] rounded p-4 flex flex-col gap-2">
                    <header className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                        {formatPeriodLabel(period)} expense estimate
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#E9DFF4] text-[#4A4455] font-mono text-[12px] leading-4">
                        {data?.forecast.eligible
                          ? `Estimate · Local ML ${data.forecast.modelVersion}`
                          : 'Eligibility gate · Insufficient history'}
                      </span>
                    </header>
                    {data?.forecast.eligible &&
                    data.forecast.lowerBoundPaise !== null &&
                    data.forecast.upperBoundPaise !== null ? (
                      <>
                        <p className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                          {formatINR(data.forecast.lowerBoundPaise, { showDecimals: false })} –{' '}
                          {formatINR(data.forecast.upperBoundPaise, { showDecimals: false })}
                        </p>
                        <p className="text-[14px] leading-5 text-[#4A4455]">
                          {data.forecast.reason}
                        </p>
                      </>
                    ) : (
                      <p className="text-[14px] leading-5 text-[#4A4455]">
                        {data?.forecast.reason ?? 'Record at least 3 months of expenses to unlock forecasts.'}
                      </p>
                    )}
                    <div>
                      <button
                        type="button"
                        onClick={() => onNavigate('ai-insights')}
                        className="text-[12px] font-semibold text-[#5300B7] hover:underline"
                      >
                        View full forecast &amp; anomaly breakdown →
                      </button>
                    </div>
                  </article>
                </div>
              )}
            </section>

            {/* Recent Transactions Ledger */}
            <section aria-label="Recent transactions" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                  Recent transactions
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative flex items-center">
                    <span className="sr-only">Search transactions</span>
                    <Search
                      className="w-[18px] h-[18px] text-[#4A4455] absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      placeholder="Search merchant or category..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-56 rounded border border-[#CCC3D7] bg-white pl-9 pr-3 py-1.5 text-[14px] leading-5 text-[#1A1C1D] placeholder:text-[#4A4455] focus:border-[#5300B7] focus:outline-none"
                    />
                  </label>

                  <select
                    aria-label="Filter by transaction type"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
                    className="rounded border border-[#CCC3D7] bg-white px-3 py-1.5 text-[12px] leading-4 font-medium text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                  >
                    <option value="all">All types</option>
                    <option value="expense">Expenses</option>
                    <option value="income">Income</option>
                  </select>
                </div>
              </div>

              <div className="w-full overflow-x-auto bg-white border border-[#CCC3D7] rounded">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CCC3D7] bg-[#F3F3F4]">
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Date
                      </th>
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Description
                      </th>
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Category
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                      >
                        Amount (INR)
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CCC3D7]">
                    {filteredRecent.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-[14px] text-[#4A4455]">
                          No transactions match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRecent.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#F3F3F4] transition-colors">
                          <td className="px-4 py-3 font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums whitespace-nowrap">
                            {formatDateIST(tx.dateIst)}
                          </td>
                          <td className="px-4 py-3 text-[14px] leading-5 text-[#1A1C1D]">
                            <button
                              type="button"
                              onClick={() => onOpenEditTx(tx)}
                              className="text-left hover:underline focus-visible:outline-[#5300B7]"
                            >
                              {tx.description}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium whitespace-nowrap ${
                                tx.type === 'income'
                                  ? 'bg-[#D1F2E1] text-[#0B462B]'
                                  : 'bg-[#EEEEEF] text-[#4A4455]'
                              }`}
                            >
                              {tx.categoryName}
                              {tx.aiConfidence !== null && tx.aiConfidence >= 0.85 && tx.type === 'expense'
                                ? ` · AI ${Math.round(tx.aiConfidence * 100)}%`
                                : ''}
                            </span>
                          </td>
                          <td
                            className={`px-4 py-3 font-mono text-[14px] leading-5 text-right tabular-nums whitespace-nowrap ${
                              tx.type === 'income' ? 'text-[#146C43]' : 'text-[#1A1C1D]'
                            }`}
                          >
                            {tx.type === 'income'
                              ? formatINR(tx.amountPaise, { showPlus: true })
                              : formatINR(-tx.amountPaise)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(tx.id)}
                              aria-label={`Delete ${tx.description}`}
                              className="inline-flex items-center justify-center w-7 h-7 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Right-Hand Rail: Quick Add & Budget Alerts (4 cols) */}
          <aside aria-label="Quick entry and budget alerts" className="lg:col-span-4 flex flex-col gap-6">
            {/* Quick Add Transaction with Live AI Suggestion */}
            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2 border-b border-[#CCC3D7] pb-2">
                <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                  Quick add
                </h2>
                <span className="font-mono text-[12px] leading-4 text-[#4A4455]">INR (₹)</span>
              </header>

              <form onSubmit={handleQuickAddSubmit} className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded bg-[#F3F3F4]">
                  <button
                    type="button"
                    onClick={() => handleQaTypeChange('expense')}
                    className={`py-1 rounded text-[12px] leading-4 font-medium ${
                      qaType === 'expense'
                        ? 'bg-white border border-[#CCC3D7] text-[#1A1C1D]'
                        : 'text-[#4A4455]'
                    }`}
                  >
                    Expense
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQaTypeChange('income')}
                    className={`py-1 rounded text-[12px] leading-4 font-medium ${
                      qaType === 'income'
                        ? 'bg-white border border-[#CCC3D7] text-[#1A1C1D]'
                        : 'text-[#4A4455]'
                    }`}
                  >
                    Income
                  </button>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Amount (₹)</span>
                  <input
                    ref={qaAmountRef}
                    type="number"
                    step="0.01"
                    min="1"
                    placeholder="450.00"
                    required
                    value={qaAmount}
                    onChange={(e) => setQaAmount(e.target.value)}
                    className="w-full rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[14px] leading-5 text-[#1A1C1D] tabular-nums focus:border-[#5300B7] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Description</span>
                  <input
                    type="text"
                    placeholder="e.g., Swiggy dinner or Metro pass"
                    required
                    value={qaDesc}
                    onChange={(e) => setQaDesc(e.target.value)}
                    className="w-full rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] placeholder:text-[#4A4455] focus:border-[#5300B7] focus:outline-none"
                  />
                </label>

                <div className="rounded bg-[#E9DFF4] p-2 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[12px] leading-4 text-[#4A4455]">
                      <Sparkles className="w-3.5 h-3.5 text-[#5300B7]" aria-hidden="true" />
                      <span>{qaSuggestion ? qaSuggestion.label : 'AI · Ready'}</span>
                    </span>
                    <span className="text-[12px] leading-4 font-medium text-[#5300B7]">
                      {qaSuggestion
                        ? qaSuggestion.isLowConfidence
                          ? 'Manual selection'
                          : qaSuggestion.suggestedCategory
                        : 'Auto-detecting...'}
                    </span>
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">
                    Category (override anytime)
                  </span>
                  <select
                    value={qaCategory}
                    onChange={(e) => {
                      setQaManualOverride(true);
                      setQaCategory(e.target.value);
                    }}
                    className="w-full rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                  >
                    {(qaCategories.length > 0 ? qaCategories : categories).map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                {qaError && (
                  <p role="alert" className="text-[12px] text-[#BA1A1A] bg-[#FFDAD6] px-2.5 py-1.5 rounded">
                    {qaError}
                  </p>
                )}
                {qaFeedback && (
                  <p className="text-[12px] text-[#0B462B] bg-[#D1F2E1] px-2.5 py-1.5 rounded">
                    {qaFeedback}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={qaSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] disabled:opacity-60 text-[14px] leading-5 font-semibold transition-colors"
                >
                  {qaSubmitting ? 'Saving...' : 'Save transaction'}
                </button>
              </form>
            </section>

            {/* Budget Utilization & Threshold Alerts */}
            <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                  Monthly budget
                </h2>
                {data && data.budget.overallLimitPaise > 0 ? (
                  <span
                    role="status"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium ${
                      data.budget.utilizationPct > 100
                        ? 'bg-[#FFDAD6] text-[#93000A]'
                        : data.budget.isAlertActive
                          ? 'bg-[#FFEEDB] text-[#614000]'
                          : 'bg-[#D1F2E1] text-[#0B462B]'
                    }`}
                  >
                    {data.budget.utilizationPct > 100
                      ? 'Over limit'
                      : data.budget.isAlertActive
                        ? `${data.budget.alertThresholdPct}% threshold`
                        : 'On track'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="text-[12px] font-semibold text-[#5300B7] hover:underline"
                  >
                    Set limit
                  </button>
                )}
              </header>

              {data && data.budget.overallLimitPaise > 0 ? (
                <>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[14px] leading-5 text-[#1A1C1D] tabular-nums">
                        {formatINR(data.budget.overallSpentPaise, { showDecimals: false })} /{' '}
                        {formatINR(data.budget.overallLimitPaise, { showDecimals: false })}
                      </span>
                      <span
                        className={`font-mono text-[12px] leading-4 tabular-nums ${
                          data.budget.utilizationPct > 100
                            ? 'text-[#BA1A1A]'
                            : data.budget.isAlertActive
                              ? 'text-[#9A5B00]'
                              : 'text-[#146C43]'
                        }`}
                      >
                        {data.budget.utilizationPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-xs bg-[#EEEEEF] overflow-hidden">
                      <div
                        className={`h-full ${
                          data.budget.utilizationPct > 100
                            ? 'bg-[#BA1A1A]'
                            : data.budget.isAlertActive
                              ? 'bg-[#805600]'
                              : 'bg-[#146C43]'
                        }`}
                        style={{ width: `${Math.min(100, data.budget.utilizationPct)}%` }}
                      />
                    </div>
                  </div>

                  {data.budget.categoryLimits.length > 0 && (
                    <div className="border-t border-[#CCC3D7] pt-3 flex flex-col gap-3">
                      {data.budget.categoryLimits.slice(0, 2).map((cat) => (
                        <div key={cat.id} className="flex items-center justify-between gap-2">
                          <div className="flex flex-col">
                            <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">
                              {cat.categoryName}
                            </span>
                            <span
                              className={`font-mono text-[12px] leading-4 tabular-nums ${
                                cat.status === 'over' ? 'text-[#BA1A1A]' : 'text-[#4A4455]'
                              }`}
                            >
                              {formatINR(cat.spentPaise, { showDecimals: false })} /{' '}
                              {formatINR(cat.limitPaise, { showDecimals: false })}
                            </span>
                          </div>
                          <span
                            role="status"
                            className={`inline-flex items-center px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium ${
                              cat.status === 'over'
                                ? 'bg-[#FFDAD6] text-[#93000A]'
                                : 'bg-[#D1F2E1] text-[#0B462B]'
                            }`}
                          >
                            {cat.status === 'over' ? 'Over limit' : 'Within budget'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[13px] text-[#4A4455]">
                  No monthly budget configured for {formatPeriodLabel(period)} yet.
                </p>
              )}
            </section>

            {/* Explainable AI Saving Recommendation */}
            {primaryTip && (
              <article className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
                <header className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                      {primaryTip.title}
                    </h3>
                    <p className="text-[12px] leading-4 text-[#4A4455]">{primaryTip.subtitle}</p>
                  </div>
                  <span className="inline-flex items-center px-2 py-1 rounded-full bg-[#E9DFF4] text-[#4A4455] font-mono text-[12px] leading-4 shrink-0">
                    {primaryTip.type === 'anomaly' ? 'Anomaly' : 'AI Tip'}
                  </span>
                </header>
                <p className="text-[14px] leading-5 text-[#1A1C1D]">{primaryTip.explanation}</p>
                <footer className="flex items-center justify-between gap-2 pt-2 border-t border-[#CCC3D7]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={primaryTip.status === 'helpful'}
                      onClick={() => handleRateRecommendation(primaryTip.id, 'helpful')}
                      className="px-3 py-1 rounded border border-[#CCC3D7] text-[#1A1C1D] hover:bg-[#F3F3F4] disabled:opacity-70 text-[12px] leading-4 font-medium transition-colors"
                    >
                      {primaryTip.status === 'helpful' ? 'Marked helpful' : 'Helpful'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRateRecommendation(primaryTip.id, 'dismissed')}
                      className="px-3 py-1 rounded text-[#4A4455] hover:bg-[#F3F3F4] text-[12px] leading-4 font-medium transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                  <span className="font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums">
                    {primaryTip.confidencePct}% conf.
                  </span>
                </footer>
              </article>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}
