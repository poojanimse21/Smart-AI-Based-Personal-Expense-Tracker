import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatINR, formatPeriodLabel } from '../lib/format';
import type { ForecastResult, RecommendationItem } from '../types';

interface AIInsightsViewProps {
  period: string;
  onMutated: () => Promise<void>;
}

export function AIInsightsView({ period, onMutated }: AIInsightsViewProps) {
  const [selectedPeriod, setSelectedPeriod] = useState(period);
  const [forecast, setForecast] = useState<ForecastResult | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        forecast: ForecastResult;
        recommendations: RecommendationItem[];
      }>(`/api/insights?period=${selectedPeriod}`);
      setForecast(res.forecast);
      setRecommendations(res.recommendations);
    } finally {
      setLoading(false);
    }
  }, [selectedPeriod]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const handleFeedback = async (id: string, status: 'helpful' | 'irrelevant' | 'dismissed') => {
    await apiRequest(`/api/insights/recommendations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadInsights();
    await onMutated();
  };

  return (
    <>
      <header className="bg-white border-b border-[#CCC3D7] px-4 lg:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-semibold text-[#1A1C1D]">
            AI Insights &amp; Forecast
          </h1>
          <p className="text-[12px] leading-4 text-[#4A4455]">
            Local in-process ML inference · Zero external AI API data sharing
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Select forecast month"
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="rounded border border-[#CCC3D7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1A1C1D]"
          >
            <option value="2026-12">Dec 2026</option>
            <option value="2026-11">Nov 2026</option>
            <option value="2026-10">Oct 2026</option>
          </select>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E9DFF4] text-[#4A4455] font-mono text-[12px] leading-4 whitespace-nowrap">
            {forecast
              ? `Model ${forecast.modelVersion} · ${forecast.eligible ? 'Eligible' : 'Cold-start'}`
              : 'Loading...'}
          </span>
        </div>
      </header>

      <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
        {/* Expense Prediction Card (Gated with Uncertainty Bounds) */}
        <section className="bg-white border border-[#CCC3D7] rounded p-4 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCC3D7] pb-2">
            <h2 className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
              {formatPeriodLabel(selectedPeriod)} expense forecast
            </h2>
            <div className="flex items-center gap-3">
              <span className="font-mono text-[12px] leading-4 text-[#4A4455] whitespace-nowrap">
                Estimate · Not a ledger entry
              </span>
              <button
                type="button"
                onClick={loadInsights}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#CCC3D7] text-[12px] font-medium text-[#1A1C1D] hover:bg-[#F3F3F4]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
          </header>

          {loading || !forecast ? (
            <p className="text-[14px] text-[#4A4455] py-4">Evaluating data sufficiency...</p>
          ) : forecast.eligible &&
            forecast.lowerBoundPaise !== null &&
            forecast.upperBoundPaise !== null &&
            forecast.pointEstimatePaise !== null ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#F3F3F4] rounded p-3 flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#4A4455]">
                    Expected range
                  </span>
                  <span className="font-mono text-[22px] leading-7 font-bold text-[#1A1C1D] tabular-nums">
                    {formatINR(forecast.lowerBoundPaise, { showDecimals: false })} –{' '}
                    {formatINR(forecast.upperBoundPaise, { showDecimals: false })}
                  </span>
                </div>
                <div className="bg-[#F3F3F4] rounded p-3 flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#4A4455]">
                    Point estimate
                  </span>
                  <span className="font-mono text-[22px] leading-7 font-bold text-[#5300B7] tabular-nums">
                    {formatINR(forecast.pointEstimatePaise, { showDecimals: false })}
                  </span>
                </div>
                <div className="bg-[#F3F3F4] rounded p-3 flex flex-col gap-1">
                  <span className="text-[12px] leading-4 font-medium text-[#4A4455]">
                    Budget overrun risk
                  </span>
                  <span
                    className={`font-mono text-[22px] leading-7 font-bold tabular-nums ${
                      forecast.overrunRiskLabel === 'High'
                        ? 'text-[#BA1A1A]'
                        : forecast.overrunRiskLabel === 'Moderate'
                          ? 'text-[#9A5B00]'
                          : 'text-[#146C43]'
                    }`}
                  >
                    {forecast.overrunRiskLabel} ({forecast.overrunRiskPct}%)
                  </span>
                </div>
              </div>

              {forecast.categoryBreakdown.length > 0 && (
                <div className="border-t border-[#CCC3D7] pt-3 flex flex-col gap-2">
                  <h3 className="text-[13px] font-semibold text-[#1A1C1D]">
                    Category-level estimate &amp; uncertainty bounds
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {forecast.categoryBreakdown.map((c) => (
                      <div
                        key={c.categoryName}
                        className="border border-[#CCC3D7] rounded px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[12px] text-[#1A1C1D] truncate">{c.categoryName}</span>
                        <span className="font-mono text-[12px] text-[#4A4455] tabular-nums whitespace-nowrap">
                          {formatINR(c.pointEstimatePaise, { showDecimals: false })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[12px] leading-4 text-[#4A4455]">{forecast.reason}</p>
            </>
          ) : (
            <div className="bg-[#F3F3F4] rounded p-4 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#9A5B00] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <p className="text-[14px] font-semibold text-[#1A1C1D]">
                  Forecast unavailable — Cold-start protection active
                </p>
                <p className="text-[13px] leading-5 text-[#4A4455]">{forecast.reason}</p>
              </div>
            </div>
          )}
        </section>

        {/* Saving Recommendations & Anomalies */}
        <section aria-label="Explainable recommendations" className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {recommendations.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-[#CCC3D7] rounded p-6 text-center">
              <p className="text-[14px] text-[#4A4455]">
                No active recommendations or anomalies for {formatPeriodLabel(selectedPeriod)}.
              </p>
            </div>
          ) : (
            recommendations.map((rec) => (
              <article
                key={rec.id}
                className="h-full bg-white border border-[#CCC3D7] rounded p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <h3 className="text-[15px] leading-5 font-semibold text-[#1A1C1D]">
                        {rec.title}
                      </h3>
                      <p className="text-[12px] leading-4 text-[#4A4455]">{rec.subtitle}</p>
                    </div>
                    <span
                      className={`px-2 py-1 rounded-full text-[11px] leading-3.5 font-medium whitespace-nowrap ${
                        rec.type === 'anomaly'
                          ? 'bg-[#FFEEDB] text-[#614000]'
                          : 'bg-[#E9DFF4] text-[#4A4455] font-mono'
                      }`}
                    >
                      {rec.type === 'anomaly' ? 'Anomaly' : 'Saving Tip'}
                    </span>
                  </header>
                  <p className="text-[14px] leading-5 text-[#1A1C1D]">{rec.explanation}</p>
                </div>

                <footer className="flex items-center justify-between gap-2 pt-3 border-t border-[#CCC3D7]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={rec.status === 'helpful'}
                      onClick={() => handleFeedback(rec.id, 'helpful')}
                      className="px-3 py-1 rounded border border-[#CCC3D7] text-[#1A1C1D] hover:bg-[#F3F3F4] disabled:opacity-70 text-[12px] leading-4 font-medium"
                    >
                      {rec.status === 'helpful' ? 'Marked helpful' : 'Helpful'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFeedback(rec.id, 'dismissed')}
                      className="px-3 py-1 rounded text-[#4A4455] hover:bg-[#F3F3F4] text-[12px] leading-4 font-medium"
                    >
                      Dismiss
                    </button>
                  </div>
                  <span className="font-mono text-[12px] leading-4 text-[#4A4455] tabular-nums">
                    {rec.confidencePct}% conf.
                  </span>
                </footer>
              </article>
            ))
          )}
        </section>
      </main>
    </>
  );
}
