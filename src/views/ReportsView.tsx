import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';

interface ReportRow {
  periodKey: string;
  label: string;
  incomePaise: number;
  expensePaise: number;
  netPaise: number;
  savingsRatePct: number;
}

interface ReportsViewProps {
  userName: string;
}

export function ReportsView({ userName }: ReportsViewProps) {
  const [granularity, setGranularity] = useState<'monthly' | 'weekly' | 'yearly'>('monthly');
  const [summaries, setSummaries] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportBanner, setExportBanner] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ granularity: string; summaries: ReportRow[] }>(
        `/api/reports?granularity=${granularity}`
      );
      setSummaries(res.summaries);
    } finally {
      setLoading(false);
    }
  }, [granularity]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportCsv = async () => {
    setExportBanner(null);
    const csvText = await apiRequest<string>('/api/reports/export.csv');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rupeeledger-${granularity}-ist.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setExportBanner(
      `Authenticated CSV export downloaded for ${userName}. Export event recorded in audit trail.`
    );
  };

  return (
    <>
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            Reports
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Reconciled ledger summaries · Authenticated account export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Report granularity"
            value={granularity}
            onChange={(e) => setGranularity(e.target.value as 'monthly' | 'weekly' | 'yearly')}
            className="rounded border border-[#CCC3D7] bg-white px-3 py-2 text-[12px] leading-4 font-medium text-[#1A1C1D]"
          >
            <option value="monthly">Monthly (Dec 2026)</option>
            <option value="weekly">Weekly</option>
            <option value="yearly">Yearly (FY 2026–27)</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-[#5300B7] text-white hover:bg-[#6D28D9] text-[14px] leading-5 font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Request CSV export</span>
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
        {exportBanner && (
          <div className="rounded bg-[#D1F2E1] text-[#0B462B] px-4 py-3 flex items-center justify-between gap-3 text-[14px]">
            <span>{exportBanner}</span>
          </div>
        )}

        <section
          aria-label="Monthly reconciliation summary"
          className="bg-white border border-[#CCC3D7] rounded overflow-x-auto"
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#CCC3D7] bg-[#F3F3F4]">
                <th scope="col" className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455]">
                  {granularity === 'weekly'
                    ? 'Week (IST)'
                    : granularity === 'yearly'
                      ? 'Year (IST)'
                      : 'Month (IST)'}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                >
                  Income
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                >
                  Expenses
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                >
                  Net Savings
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-[12px] leading-4 font-medium text-[#4A4455] text-right"
                >
                  Savings Rate
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CCC3D7]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[14px] text-[#4A4455]">
                    Reconciling ledger periods...
                  </td>
                </tr>
              ) : summaries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[14px] text-[#4A4455]">
                    No verified ledger entries recorded yet for this granularity.
                  </td>
                </tr>
              ) : (
                summaries.map((row) => (
                  <tr key={row.periodKey} className="hover:bg-[#F3F3F4] transition-colors">
                    <td className="px-4 py-3 font-mono text-[12px] leading-4 text-[#1A1C1D] tabular-nums whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 font-mono text-[14px] leading-5 text-[#1A1C1D] text-right tabular-nums whitespace-nowrap">
                      {formatINR(row.incomePaise)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[14px] leading-5 text-[#1A1C1D] text-right tabular-nums whitespace-nowrap">
                      {formatINR(row.expensePaise)}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-[14px] leading-5 text-right tabular-nums whitespace-nowrap ${
                        row.netPaise >= 0 ? 'text-[#146C43]' : 'text-[#BA1A1A]'
                      }`}
                    >
                      {row.netPaise >= 0
                        ? formatINR(row.netPaise, { showPlus: true })
                        : formatINR(row.netPaise)}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-[12px] leading-4 text-right tabular-nums whitespace-nowrap ${
                        row.savingsRatePct >= 0 ? 'text-[#146C43]' : 'text-[#BA1A1A]'
                      }`}
                    >
                      {row.savingsRatePct.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </main>
    </>
  );
}
