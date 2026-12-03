import React, { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  AISuggestionResult,
  CategoryItem,
  PaymentMethod,
  TransactionRecord,
  TransactionType,
} from '../types';

interface TransactionDrawerProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryItem[];
  editingTx: TransactionRecord | null;
  onSaved: () => void;
}

const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'Debit Card', 'Credit Card', 'NEFT', 'IMPS', 'Cash'];

export function TransactionDrawer({
  open,
  onClose,
  categories,
  editingTx,
  onSaved,
}: TransactionDrawerProps) {
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [dateIst, setDateIst] = useState('2026-12-03');
  const [description, setDescription] = useState('');
  const [categoryName, setCategoryName] = useState('Groceries');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [aiSuggestion, setAiSuggestion] = useState<AISuggestionResult | null>(null);
  const [manualOverride, setManualOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  useEffect(() => {
    if (!open) return;
    setError(null);
    setIdempotencyKey(crypto.randomUUID());
    if (editingTx) {
      setTxType(editingTx.type);
      setAmount((editingTx.amountPaise / 100).toFixed(2));
      setDateIst(editingTx.dateIst);
      setDescription(editingTx.description);
      setCategoryName(editingTx.categoryName);
      setPaymentMethod(editingTx.paymentMethod);
      setManualOverride(true);
      setAiSuggestion(
        editingTx.aiSuggestedCategory
          ? {
              suggestedCategory: editingTx.aiSuggestedCategory,
              confidence: editingTx.aiConfidence ?? 0.9,
              label: `AI · ${Math.round((editingTx.aiConfidence ?? 0.9) * 100)}% conf.`,
              isLowConfidence: false,
              method: 'recorded',
              modelVersion: editingTx.aiModelVersion ?? 'v1.4.2',
            }
          : null
      );
    } else {
      setTxType('expense');
      setAmount('');
      setDateIst('2026-12-03');
      setDescription('');
      setCategoryName('Groceries');
      setPaymentMethod('UPI');
      setManualOverride(false);
      setAiSuggestion(null);
    }
  }, [open, editingTx]);

  useEffect(() => {
    if (!open || editingTx || manualOverride) return;
    const trimmed = description.trim();
    if (trimmed.length < 2) {
      setAiSuggestion(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<AISuggestionResult>('/api/ai/suggest-category', {
          method: 'POST',
          body: JSON.stringify({ description: trimmed, type: txType }),
        });
        setAiSuggestion(res);
        if (!res.isLowConfidence && res.suggestedCategory) {
          setCategoryName(res.suggestedCategory);
        }
      } catch {
        // Fallback to manual selection without blocking entry
        setAiSuggestion({
          suggestedCategory: null,
          confidence: 0,
          label: 'AI · Fallback',
          isLowConfidence: true,
          method: 'manual-fallback',
          modelVersion: 'v1.4.2',
        });
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [description, txType, open, editingTx, manualOverride]);

  if (!open) return null;

  const filteredCats = categories.filter((c) => c.type === txType);
  const displayCats = filteredCats.length > 0 ? filteredCats : categories;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setTxType(nextType);
    setManualOverride(false);
    const first = categories.find((c) => c.type === nextType);
    if (first) setCategoryName(first.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter a valid positive amount in INR.');
      return;
    }
    if (!description.trim()) {
      setError('Description is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        type: txType,
        amount: numAmt,
        dateIst,
        description: description.trim(),
        categoryName,
        paymentMethod,
        aiSuggestedCategory: aiSuggestion?.suggestedCategory ?? null,
        aiConfidence: aiSuggestion?.confidence ?? null,
        aiModelVersion: aiSuggestion?.modelVersion ?? 'v1.4.2',
      };

      if (editingTx) {
        await apiRequest(`/api/transactions/${editingTx.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/transactions', {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(payload),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1A1C1D]/40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div className="w-full max-w-md bg-white border-l border-[#CCC3D7] p-6 flex flex-col gap-5 min-h-screen overflow-y-auto">
        <header className="flex items-center justify-between border-b border-[#CCC3D7] pb-3">
          <h2 id="drawer-title" className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
            {editingTx ? 'Edit transaction' : 'Add transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="inline-flex items-center justify-center w-8 h-8 rounded border border-[#CCC3D7] text-[#4A4455] hover:bg-[#F3F3F4]"
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Type Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded bg-[#F3F3F4]">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-1.5 rounded text-[12px] leading-4 font-medium transition-colors ${
                txType === 'expense'
                  ? 'bg-white border border-[#CCC3D7] text-[#1A1C1D]'
                  : 'text-[#4A4455]'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-1.5 rounded text-[12px] leading-4 font-medium transition-colors ${
                txType === 'income'
                  ? 'bg-white border border-[#CCC3D7] text-[#1A1C1D]'
                  : 'text-[#4A4455]'
              }`}
            >
              Income
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Amount (₹)</span>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="500.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[14px] leading-5 text-[#1A1C1D] tabular-nums focus:border-[#5300B7] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Date (IST)</span>
              <input
                type="date"
                required
                value={dateIst}
                onChange={(e) => setDateIst(e.target.value)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 font-mono text-[13px] leading-5 text-[#1A1C1D] tabular-nums focus:border-[#5300B7] focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Description</span>
            <input
              type="text"
              required
              maxLength={200}
              placeholder="e.g., Zomato dinner or Airtel fiber"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
            />
          </label>

          {!editingTx && (
            <div className="rounded bg-[#E9DFF4] p-2.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] leading-4 text-[#4A4455]">
                <Sparkles className="w-3.5 h-3.5 text-[#5300B7]" aria-hidden="true" />
                <span>{aiSuggestion ? aiSuggestion.label : 'AI · Ready'}</span>
              </span>
              <span className="text-[12px] leading-4 font-medium text-[#5300B7]">
                {aiSuggestion
                  ? aiSuggestion.isLowConfidence
                    ? 'Manual selection'
                    : aiSuggestion.suggestedCategory
                  : 'Auto-detecting...'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Category</span>
              <select
                value={categoryName}
                onChange={(e) => {
                  setManualOverride(true);
                  setCategoryName(e.target.value);
                }}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              >
                {displayCats.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] leading-4 font-medium text-[#1A1C1D]">Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[14px] leading-5 text-[#1A1C1D] focus:border-[#5300B7] focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {dateIst > '2026-12-03' && (
            <p className="text-[12px] leading-4 text-[#9A5B00] bg-[#FFEEDB] px-3 py-2 rounded">
              Future-dated entries are marked as Scheduled and excluded from posted actuals until their IST date arrives.
            </p>
          )}

          {error && (
            <p role="alert" className="text-[12px] leading-4 text-[#BA1A1A] bg-[#FFDAD6] px-3 py-2 rounded">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full py-2.5 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] disabled:opacity-60 text-[14px] leading-5 font-semibold transition-colors"
          >
            {submitting ? 'Saving...' : editingTx ? 'Update transaction' : 'Save transaction'}
          </button>
        </form>
      </div>
    </div>
  );
}
