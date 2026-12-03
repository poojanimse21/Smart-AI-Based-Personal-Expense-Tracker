import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatINR, formatPeriodLabel } from '../lib/format';
import type { BudgetSummary, CategoryItem } from '../types';

interface BudgetsViewProps {
  period: string;
  categories: CategoryItem[];
  onMutated: () => Promise<void>;
}

export function BudgetsView({ period, categories, onMutated }: BudgetsViewProps) {
  const [selectedMonth, setSelectedMonth] = useState(period);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [limitInput, setLimitInput] = useState('50000');
  const [thresholdInput, setThresholdInput] = useState('85');
  const [savingOverall, setSavingOverall] = useState(false);

  // Add category limit form
  const [newCatName, setNewCatName] = useState('Groceries');
  const [newCatLimit, setNewCatLimit] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadBudget = useCallback(async () => {
    const res = await apiRequest<{ budget: BudgetSummary }>(`/api/budgets?month=${selectedMonth}`);
    setBudget(res.budget);
    setLimitInput(
      res.budget.overallLimitPaise > 0
        ? String(Math.round(res.budget.overallLimitPaise / 100))
        : ''
    );
    setThresholdInput(String(res.budget.alertThresholdPct || 85));
  }, [selectedMonth]);

  useEffect(() => {
    loadBudget();
  }, [loadBudget]);

  const handleSaveOverall = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(limitInput);
    if (!Number.isFinite(val) || val <= 0) return;
    setSavingOverall(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ budget: BudgetSummary }>('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          month: selectedMonth,
          overallLimit: val,
          alertThresholdPct: Number(thresholdInput) || 85,
        }),
      });
      setBudget(res.budget);
      setStatusMsg('Monthly overall limit updated.');
      await onMutated();
    } finally {
      setSavingOverall(false);
    }
  };

  const handleSaveCategoryLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(newCatLimit);
    if (!Number.isFinite(val) || val <= 0) return;
    setStatusMsg(null);
    const res = await apiRequest<{ budget: BudgetSummary }>('/api/budgets/category', {
      method: 'PUT',
      body: JSON.stringify({
        month: selectedMonth,
        categoryName: newCatName,
        limit: val,
      }),
    });
    setBudget(res.budget);
    setNewCatLimit('');
    setStatusMsg(`Saved category limit for ${newCatName}.`);
    await onMutated();
  };

  const handleDeleteCatLimit = async (id: string) => {
    await apiRequest(`/api/budgets/category/${id}`, { method: 'DELETE' });
    await loadBudget();
    await onMutated();
  };

  const expenseCategories = categories.filter((c) => c.type === 'expense');

  return (
    <>
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            Budgets
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Monthly overall &amp; category limits · {formatPeriodLabel(selectedMonth)} (IST)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Select budget month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded border border-[#CCC3D7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1A1C1D]"
          >
            <option value="2026-12">Dec 2026</option>
            <option value="2026-11">Nov 2026</option>
            <option value="2026-10">Oct 2026</option>
          </select>

          {budget && budget.overallLimitPaise > 0 && (
            <span
              role="status"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] leading-3.5 font-medium whitespace-nowrap ${
                budget.utilizationPct > 100
                  ? 'bg-[#FFDAD6] text-[#93000A]'
                  : budget.isAlertActive
                    ? 'bg-[#FFEEDB] text-[#614000]'
                    : 'bg-[#D1F2E1] text-[#0B462B]'
              }`}
            >
              {budget.utilizationPct > 100
                ? 'Over budget'
                : budget.isAlertActive
                  ? `${budget.alertThresholdPct}% alert active`
                  : 'Within budget'}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
        {statusMsg && (
          <p className="text-[13px] bg-[#D1F2E1] text-[#0B462B] px-4 py-2 rounded">{statusMsg}</p>
        )}

        {/* Overall Monthly Budget Card */}
        <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-4">
          <form onSubmit={handleSaveOverall} className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
                Overall monthly limit
              </h2>
              <p className="text-[12px] leading-4 text-[#4A4455]">
                Recalculated automatically from verified expense entries
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                <span className="text-[12px] leading-4 font-medium text-[#4A4455]">Limit (₹)</span>
                <input
                  type="number"
                  min="500"
                  step="500"
                  required
                  placeholder="50000"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  className="w-32 rounded border border-[#CCC3D7] bg-white px-2.5 py-1.5 font-mono text-[14px] leading-5 text-[#1A1C1D] tabular-nums focus:border-[#5300B7] focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="text-[12px] leading-4 font-medium text-[#4A4455]">Alert %</span>
                <input
                  type="number"
                  min="50"
                  max="100"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-20 rounded border border-[#CCC3D7] bg-white px-2.5 py-1.5 font-mono text-[14px] leading-5 text-[#1A1C1D] tabular-nums focus:border-[#5300B7] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={savingOverall}
                className="px-3 py-1.5 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[12px] leading-4 font-medium transition-colors"
              >
                {savingOverall ? 'Saving...' : 'Update'}
              </button>
            </div>
          </form>

          {budget && budget.overallLimitPaise > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                  {formatINR(budget.overallSpentPaise)} / {formatINR(budget.overallLimitPaise)}
                </span>
                <span
                  className={`font-mono text-[14px] leading-5 tabular-nums ${
                    budget.utilizationPct > 100
                      ? 'text-[#BA1A1A]'
                      : budget.isAlertActive
                        ? 'text-[#9A5B00]'
                        : 'text-[#146C43]'
                  }`}
                >
                  {budget.utilizationPct.toFixed(1)}% used
                </span>
              </div>
              <div className="w-full h-3 rounded-xs bg-[#EEEEEF] overflow-hidden">
                <div
                  className={`h-full ${
                    budget.utilizationPct > 100
                      ? 'bg-[#BA1A1A]'
                      : budget.isAlertActive
                        ? 'bg-[#805600]'
                        : 'bg-[#146C43]'
                  }`}
                  style={{ width: `${Math.min(100, budget.utilizationPct)}%` }}
                />
              </div>
            </>
          ) : (
            <p className="text-[14px] text-[#4A4455]">
              No overall limit set for {formatPeriodLabel(selectedMonth)}. Enter a limit above and click Update.
            </p>
          )}
        </section>

        {/* Category Budgets Grid */}
        <section aria-label="Category spending limits" className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {(budget?.categoryLimits ?? []).map((cat) => {
            const isFixed = cat.categoryName === 'Rent & Utilities' && cat.status !== 'over';
            const badgeStyle =
              cat.status === 'over'
                ? 'bg-[#FFDAD6] text-[#93000A]'
                : 'bg-[#D1F2E1] text-[#0B462B]';
            const badgeText =
              cat.status === 'over' ? 'Over limit' : isFixed ? 'Fixed' : 'Within budget';
            const barColor =
              cat.status === 'over'
                ? 'bg-[#BA1A1A]'
                : isFixed
                  ? 'bg-[#5300B7]'
                  : cat.status === 'warning'
                    ? 'bg-[#805600]'
                    : 'bg-[#146C43]';

            return (
              <article
                key={cat.id}
                className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-3"
              >
                <header className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                    {cat.categoryName}
                  </h3>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium whitespace-nowrap ${badgeStyle}`}
                    >
                      {badgeText}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteCatLimit(cat.id)}
                      aria-label={`Remove ${cat.categoryName} limit`}
                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </header>
                <div className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between">
                    <span
                      className={`font-mono text-[14px] leading-5 tabular-nums ${
                        cat.status === 'over' ? 'text-[#BA1A1A]' : 'text-[#1A1C1D]'
                      }`}
                    >
                      {formatINR(cat.spentPaise, { showDecimals: false })} /{' '}
                      {formatINR(cat.limitPaise, { showDecimals: false })}
                    </span>
                    <span
                      className={`font-mono text-[12px] leading-4 tabular-nums ${
                        cat.status === 'over'
                          ? 'text-[#BA1A1A]'
                          : cat.status === 'warning'
                            ? 'text-[#9A5B00]'
                            : 'text-[#146C43]'
                      }`}
                    >
                      {cat.utilizationPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-xs bg-[#EEEEEF] overflow-hidden">
                    <div
                      className={`h-full ${barColor}`}
                      style={{ width: `${Math.min(100, cat.utilizationPct)}%` }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* Add or Update Category Limit */}
        <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
          <h2 className="font-headline text-[16px] font-semibold text-[#1A1C1D]">
            Set category limit
          </h2>
          <form onSubmit={handleSaveCategoryLimit} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4A4455]">Category</span>
              <select
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] text-[#1A1C1D]"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4A4455]">Monthly limit (₹)</span>
              <input
                type="number"
                min="100"
                step="100"
                required
                placeholder="5000"
                value={newCatLimit}
                onChange={(e) => setNewCatLimit(e.target.value)}
                className="w-40 rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[14px] tabular-nums"
              />
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] font-semibold"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Save category limit</span>
            </button>
          </form>
        </section>
      </main>
    </>
  );
}
