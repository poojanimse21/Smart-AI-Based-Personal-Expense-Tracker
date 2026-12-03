import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Edit3, Plus, Repeat, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateIST, formatINR } from '../lib/format';
import type { CategoryItem, PaymentMethod, RecurringTemplate, TransactionRecord, TransactionType } from '../types';

interface TransactionsViewProps {
  categories: CategoryItem[];
  onOpenNewTx: () => void;
  onOpenEditTx: (tx: TransactionRecord) => void;
  refreshSignal: number;
  onMutated: () => Promise<void>;
}

export function TransactionsView({
  categories,
  onOpenNewTx,
  onOpenEditTx,
  refreshSignal,
  onMutated,
}: TransactionsViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'recurring'>('ledger');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');

  // Recurring templates
  const [templates, setTemplates] = useState<RecurringTemplate[]>([]);
  const [recDesc, setRecDesc] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<TransactionType>('expense');
  const [recCat, setRecCat] = useState('Rent & Utilities');
  const [recMethod, setRecMethod] = useState<PaymentMethod>('UPI');
  const [recFreq, setRecFreq] = useState<'monthly' | 'weekly'>('monthly');
  const [recDate, setRecDate] = useState('2026-12-05');
  const [recStatus, setRecStatus] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search,
        type: typeFilter,
        category: catFilter,
        sort: sortOrder,
      });
      const res = await apiRequest<{ transactions: TransactionRecord[] }>(
        `/api/transactions?${params.toString()}`
      );
      setTransactions(res.transactions);
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, catFilter, sortOrder]);

  const loadRecurring = useCallback(async () => {
    try {
      const res = await apiRequest<{ templates: RecurringTemplate[] }>('/api/recurring');
      setTemplates(res.templates);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadTransactions();
    loadRecurring();
  }, [loadTransactions, loadRecurring, refreshSignal]);

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/transactions/${id}`, { method: 'DELETE' });
    await loadTransactions();
    await onMutated();
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecStatus(null);
    const numAmt = Number(recAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0 || !recDesc.trim()) return;
    await apiRequest('/api/recurring', {
      method: 'POST',
      body: JSON.stringify({
        type: recType,
        amount: numAmt,
        description: recDesc.trim(),
        categoryName: recCat,
        paymentMethod: recMethod,
        frequency: recFreq,
        nextDueDate: recDate,
      }),
    });
    setRecDesc('');
    setRecAmount('');
    setRecStatus('Recurring reminder saved.');
    await loadRecurring();
  };

  const handlePostDue = async (id: string) => {
    setRecStatus(null);
    try {
      await apiRequest(`/api/recurring/${id}/post`, { method: 'POST' });
      setRecStatus('Posted due recurring entry into verified ledger.');
      await loadRecurring();
      await loadTransactions();
      await onMutated();
    } catch (err) {
      setRecStatus(err instanceof Error ? err.message : 'Unable to post template.');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    await apiRequest(`/api/recurring/${id}`, { method: 'DELETE' });
    await loadRecurring();
  };

  return (
    <>
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            Transactions
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Verified income &amp; expense ledger · Search, filter, or edit entries
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewTx}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] leading-5 font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Add transaction</span>
        </button>
      </header>

      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
        {/* Sub-view Switcher: Ledger vs Recurring Templates */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3 py-1.5 rounded text-[13px] font-medium transition-colors ${
              subTab === 'ledger'
                ? 'bg-[#5300B7] text-white'
                : 'bg-white border border-[#CCC3D7] text-[#4A4455] hover:bg-[#F3F3F4]'
            }`}
          >
            Verified ledger ({transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('recurring')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-medium transition-colors ${
              subTab === 'recurring'
                ? 'bg-[#5300B7] text-white'
                : 'bg-white border border-[#CCC3D7] text-[#4A4455] hover:bg-[#F3F3F4]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recurring reminders ({templates.length})</span>
          </button>
        </div>

        {subTab === 'ledger' ? (
          <>
            {/* Filter & Search Bar */}
            <section
              aria-label="Transaction filters"
              className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <label className="relative flex items-center w-full sm:w-72">
                  <span className="sr-only">Search ledger</span>
                  <Search
                    className="w-[18px] h-[18px] text-[#4A4455] absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    placeholder="Search merchant, note, or UPI..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full rounded border border-[#CCC3D7] bg-white pl-9 pr-3 py-2 text-[14px] leading-5 text-[#1A1C1D] placeholder:text-[#4A4455] focus:border-[#5300B7] focus:outline-none"
                  />
                </label>

                <select
                  aria-label="Filter by type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
                  className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[12px] leading-4 font-medium text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                >
                  <option value="all">All types</option>
                  <option value="expense">Expenses</option>
                  <option value="income">Income</option>
                </select>

                <select
                  aria-label="Filter by category"
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[12px] leading-4 font-medium text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                >
                  <option value="all">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort transactions"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(
                      e.target.value as 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'
                    )
                  }
                  className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[12px] leading-4 font-medium text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
                >
                  <option value="date_desc">Newest first</option>
                  <option value="date_asc">Oldest first</option>
                  <option value="amount_desc">Highest amount</option>
                  <option value="amount_asc">Lowest amount</option>
                </select>
              </div>

              <span className="font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums">
                {transactions.length} entries shown
              </span>
            </section>

            {/* Full Ledger Table */}
            <section aria-label="Transaction history" className="flex flex-col gap-3">
              <div className="w-full overflow-x-auto bg-white border border-[#CCC3D7] rounded">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CCC3D7] bg-[#F3F3F4]">
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Date (IST)
                      </th>
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Description
                      </th>
                      <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                        Method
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
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-[#4A4455]">
                          Loading ledger entries...
                        </td>
                      </tr>
                    ) : transactions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-[#4A4455]">
                          No ledger entries found. Click &ldquo;Add transaction&rdquo; to record one.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#F3F3F4] transition-colors">
                          <td className="px-4 py-3 font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums whitespace-nowrap">
                            {formatDateIST(tx.dateIst)}
                          </td>
                          <td className="px-4 py-3 text-[14px] leading-5 text-[#1A1C1D]">
                            <span>{tx.description}</span>
                            {tx.status === 'scheduled' && (
                              <span className="ml-2 text-[11px] font-mono text-[#9A5B00]">
                                · Scheduled
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[12px] leading-4 text-[#4A4455] whitespace-nowrap">
                            {tx.paymentMethod}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium whitespace-nowrap ${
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
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenEditTx(tx)}
                                aria-label={`Edit ${tx.description}`}
                                className="inline-flex items-center justify-center w-7 h-7 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#E9DFF4] hover:text-[#5300B7]"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(tx.id)}
                                aria-label={`Delete ${tx.description}`}
                                className="inline-flex items-center justify-center w-7 h-7 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-[#CCC3D7] pb-2">
                <h2 className="font-headline text-[18px] font-semibold text-[#1A1C1D]">
                  Configured reminders
                </h2>
                <span className="text-[12px] text-[#4A4455]">
                  Reminders stay separate until posted
                </span>
              </div>

              {recStatus && (
                <p className="text-[12px] bg-[#D1F2E1] text-[#0B462B] px-3 py-2 rounded">
                  {recStatus}
                </p>
              )}

              {templates.length === 0 ? (
                <p className="text-[14px] text-[#4A4455] py-4">
                  No recurring templates yet. Add monthly rent, Wi-Fi, or salary reminders on the right.
                </p>
              ) : (
                <div className="divide-y divide-[#CCC3D7]">
                  {templates.map((tpl) => (
                    <div key={tpl.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[14px] font-medium text-[#1A1C1D]">
                          {tpl.description}
                        </span>
                        <span className="font-mono text-[12px] text-[#4A4455]">
                          {tpl.categoryName} · {tpl.frequency} · Next due {formatDateIST(tpl.nextDueDate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[14px] font-semibold tabular-nums text-[#1A1C1D]">
                          {formatINR(tpl.amountPaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePostDue(tpl.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#E9DFF4] text-[#5300B7] hover:bg-[#5300B7] hover:text-white text-[12px] font-medium transition-colors"
                        >
                          <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Post entry</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          aria-label={`Delete ${tpl.description}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] font-semibold text-[#1A1C1D] border-b border-[#CCC3D7] pb-2">
                New recurring template
              </h2>
              <form onSubmit={handleAddTemplate} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-[#1A1C1D]">Description</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Airtel Fiber Broadband"
                    value={recDesc}
                    onChange={(e) => setRecDesc(e.target.value)}
                    className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Amount (₹)</span>
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      placeholder="999.00"
                      value={recAmount}
                      onChange={(e) => setRecAmount(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[14px] tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Type</span>
                    <select
                      value={recType}
                      onChange={(e) => setRecType(e.target.value as TransactionType)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    >
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Category</span>
                    <select
                      value={recCat}
                      onChange={(e) => setRecCat(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Frequency</span>
                    <select
                      value={recFreq}
                      onChange={(e) => setRecFreq(e.target.value as 'monthly' | 'weekly')}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="weekly">Weekly</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Method</span>
                    <select
                      value={recMethod}
                      onChange={(e) => setRecMethod(e.target.value as PaymentMethod)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px]"
                    >
                      <option value="UPI">UPI</option>
                      <option value="NEFT">NEFT</option>
                      <option value="Debit Card">Debit Card</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="IMPS">IMPS</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium text-[#1A1C1D]">Next due (IST)</span>
                    <input
                      type="date"
                      required
                      value={recDate}
                      onChange={(e) => setRecDate(e.target.value)}
                      className="rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[13px]"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] font-semibold"
                >
                  Save recurring reminder
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </>
  );
}
