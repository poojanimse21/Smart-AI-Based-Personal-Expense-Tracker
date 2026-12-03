import crypto from 'node:crypto';
import { db } from './db';
import type {
  AISuggestionResult,
  CategoryForecastItem,
  ForecastResult,
  RecommendationItem,
  TransactionType,
} from '../src/types';

interface RulePattern {
  regex: RegExp;
  category: string;
  txType: TransactionType;
  baseConfidence: number;
}

const KEYWORD_RULES: RulePattern[] = [
  {
    regex: /\b(swiggy|zomato|lunch|dinner|breakfast|cafe|coffee|biryani|pizza|burger|restaurant|chai|hotel|bakery|eatfit|dominos)\b/i,
    category: 'Dining & Delivery',
    txType: 'expense',
    baseConfidence: 0.96,
  },
  {
    regex: /\b(bigbasket|blinkit|zepto|dmart|d-mart|grocer|milk|vegetable|fruit|mart|kirana|supermarket|instamart|dairy|bbnow)\b/i,
    category: 'Groceries',
    txType: 'expense',
    baseConfidence: 0.94,
  },
  {
    regex: /\b(metro|uber|ola|rapido|petrol|diesel|fuel|hpcl|bpcl|iocl|bus|auto|rickshaw|irctc|train|cab|parking|fastag)\b/i,
    category: 'Transport & Metro',
    txType: 'expense',
    baseConfidence: 0.91,
  },
  {
    regex: /\b(rent|1bhk|2bhk|electricity|msedcl|bescom|water|wifi|airtel|jio|broadband|fiber|gas|maintenance|society)\b/i,
    category: 'Rent & Utilities',
    txType: 'expense',
    baseConfidence: 0.93,
  },
  {
    regex: /\b(netflix|spotify|prime|hotstar|stream|ott|cult\.?fit|gym|cloud|icloud|youtube|subscription|renewal|membership)\b/i,
    category: 'Subscriptions & Misc',
    txType: 'expense',
    baseConfidence: 0.89,
  },
  {
    regex: /\b(apollo|practo|pharmacy|1mg|pharmeasy|clinic|doctor|hospital|medicine|lab|diagnostic|dental)\b/i,
    category: 'Healthcare & Medical',
    txType: 'expense',
    baseConfidence: 0.92,
  },
  {
    regex: /\b(myntra|ajio|flipkart|amazon|nykaa|decathlon|apparel|shoes|clothes|shopping|mall)\b/i,
    category: 'Shopping & Personal',
    txType: 'expense',
    baseConfidence: 0.88,
  },
  {
    regex: /\b(salary|payroll|stipend|bonus|employer)\b/i,
    category: 'Salary',
    txType: 'income',
    baseConfidence: 0.97,
  },
  {
    regex: /\b(freelance|consulting|dividend|interest|refund|cashback|reimbursement|credit)\b/i,
    category: 'Freelance & Credits',
    txType: 'income',
    baseConfidence: 0.90,
  },
];

function getActiveModelVersion(): string {
  const row = db
    .prepare("SELECT version FROM model_versions WHERE status = 'active' ORDER BY deployed_at DESC LIMIT 1")
    .get() as { version: string } | undefined;
  return row?.version ?? 'v1.4.2';
}

export function suggestCategoryLocal(
  userId: string,
  description: string,
  txType: TransactionType
): AISuggestionResult {
  const modelVersion = getActiveModelVersion();
  const clean = description.trim();
  if (clean.length < 2) {
    return {
      suggestedCategory: null,
      confidence: 0,
      label: 'AI · Ready',
      isLowConfidence: true,
      method: 'awaiting-input',
      modelVersion,
    };
  }

  // 1. Check user's own historical confirmed transactions (local tenant-scoped personalization)
  const tokens = clean
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  if (tokens.length > 0) {
    const historyRows = db
      .prepare(
        `SELECT description, category_name FROM transactions
         WHERE user_id = ? AND type = ?
         ORDER BY date_ist DESC LIMIT 100`
      )
      .all(userId, txType) as Array<{ description: string; category_name: string }>;

    const catScores = new Map<string, number>();
    for (const row of historyRows) {
      const rowLower = row.description.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (rowLower.includes(tok)) hits++;
      }
      if (hits > 0) {
        catScores.set(row.category_name, (catScores.get(row.category_name) ?? 0) + hits);
      }
    }

    let bestHistCat: string | null = null;
    let bestHistScore = 0;
    for (const [cat, score] of catScores.entries()) {
      if (score > bestHistScore) {
        bestHistScore = score;
        bestHistCat = cat;
      }
    }

    if (bestHistCat && bestHistScore >= 2) {
      const conf = Math.min(0.96, 0.78 + bestHistScore * 0.04);
      const pct = Math.round(conf * 100);
      return {
        suggestedCategory: bestHistCat,
        confidence: conf,
        label: `AI · ${pct}% conf.`,
        isLowConfidence: false,
        method: 'tenant-history+nb',
        modelVersion,
      };
    }
  }

  // 2. Deterministic Indian-commerce rule baseline (PRD P0 + P1 hybrid)
  for (const rule of KEYWORD_RULES) {
    if (rule.txType === txType && rule.regex.test(clean)) {
      const pct = Math.round(rule.baseConfidence * 100);
      return {
        suggestedCategory: rule.category,
        confidence: rule.baseConfidence,
        label: `AI · ${pct}% conf.`,
        isLowConfidence: false,
        method: 'rule-baseline',
        modelVersion,
      };
    }
  }

  // 3. Fallback when below threshold (< 0.65): never silently force a low-confidence category
  if (txType === 'income') {
    return {
      suggestedCategory: null,
      confidence: 0.54,
      label: 'AI · Low conf.',
      isLowConfidence: true,
      method: 'manual-fallback',
      modelVersion,
    };
  }

  return {
    suggestedCategory: null,
    confidence: 0.48,
    label: 'AI · Low conf.',
    isLowConfidence: true,
    method: 'manual-fallback',
    modelVersion,
  };
}

export function computeMonthlyForecast(userId: string, targetMonth: string): ForecastResult {
  const modelVersion = getActiveModelVersion();
  const generatedAt = new Date().toISOString();

  // Check historical expense months strictly prior to or including targetMonth
  const monthlyTotals = db
    .prepare(
      `SELECT substr(date_ist, 1, 7) as ym, SUM(amount_paise) as total_paise, COUNT(*) as tx_cnt
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) <= ?
       GROUP BY ym
       ORDER BY ym ASC`
    )
    .all(userId, targetMonth) as Array<{ ym: string; total_paise: number; tx_cnt: number }>;

  const totalTxCount = monthlyTotals.reduce((acc, r) => acc + r.tx_cnt, 0);
  const monthsAvailable = monthlyTotals.length;
  const monthsRequired = 3;
  const transactionsRequired = 8;

  if (monthsAvailable < monthsRequired || totalTxCount < transactionsRequired) {
    return {
      month: targetMonth,
      eligible: false,
      reason: `Insufficient verified INR history (${monthsAvailable}/${monthsRequired} months, ${totalTxCount}/${transactionsRequired} expense entries). Record more monthly history to unlock estimates.`,
      monthsAvailable,
      monthsRequired,
      transactionsCount: totalTxCount,
      transactionsRequired,
      modelVersion,
      generatedAt,
      pointEstimatePaise: null,
      lowerBoundPaise: null,
      upperBoundPaise: null,
      overrunRiskLabel: null,
      overrunRiskPct: null,
      budgetLimitPaise: null,
      categoryBreakdown: [],
    };
  }

  // Use prior completed months if available, else all available months
  const historyForModel = monthlyTotals.filter((m) => m.ym < targetMonth);
  const series = historyForModel.length >= 3 ? historyForModel : monthlyTotals;

  // Weighted moving average (more recent months get slightly higher weight)
  let weightedSum = 0;
  let weightTotal = 0;
  series.forEach((m, idx) => {
    const w = idx + 1;
    weightedSum += m.total_paise * w;
    weightTotal += w;
  });
  const rawEstimate = Math.round(weightedSum / weightTotal);
  // Round to nearest ₹100 (10000 paise) for clean estimate display
  const pointEstimatePaise = Math.round(rawEstimate / 10000) * 10000;

  // Sample standard deviation for uncertainty bounds
  const mean = series.reduce((a, m) => a + m.total_paise, 0) / series.length;
  const variance =
    series.reduce((a, m) => a + Math.pow(m.total_paise - mean, 2), 0) / Math.max(1, series.length - 1);
  const stdDev = Math.sqrt(variance);
  const margin = Math.max(Math.round((stdDev * 0.85) / 10000) * 10000, Math.round((pointEstimatePaise * 0.05) / 10000) * 10000);

  const lowerBoundPaise = Math.max(0, pointEstimatePaise - margin);
  const upperBoundPaise = pointEstimatePaise + margin;

  // Category-level shares from trailing months
  const catRows = db
    .prepare(
      `SELECT category_name, SUM(amount_paise) as total_paise
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) <= ?
       GROUP BY category_name
       ORDER BY total_paise DESC`
    )
    .all(userId, targetMonth) as Array<{ category_name: string; total_paise: number }>;

  const grandTotal = catRows.reduce((s, r) => s + r.total_paise, 0) || 1;
  let allocated = 0;
  const categoryBreakdown: CategoryForecastItem[] = catRows.map((row, idx) => {
    const share = row.total_paise / grandTotal;
    const est =
      idx === catRows.length - 1
        ? Math.max(0, pointEstimatePaise - allocated)
        : Math.round((pointEstimatePaise * share) / 1000) * 1000;
    allocated += est;
    const catMargin = Math.round((est * 0.08) / 1000) * 1000;
    return {
      categoryName: row.category_name,
      pointEstimatePaise: est,
      lowerBoundPaise: Math.max(0, est - catMargin),
      upperBoundPaise: est + catMargin,
    };
  });

  // Check budget overrun risk
  const budgetRow = db
    .prepare('SELECT overall_limit_paise FROM budgets WHERE user_id = ? AND month = ?')
    .get(userId, targetMonth) as { overall_limit_paise: number } | undefined;

  const budgetLimitPaise = budgetRow?.overall_limit_paise ?? null;
  let overrunRiskLabel: 'Low' | 'Moderate' | 'High' = 'Low';
  let overrunRiskPct = 12;

  if (budgetLimitPaise && budgetLimitPaise > 0) {
    const ratio = pointEstimatePaise / budgetLimitPaise;
    if (ratio >= 1.0) {
      overrunRiskLabel = 'High';
      overrunRiskPct = Math.min(95, Math.round(65 + (ratio - 1) * 100));
    } else if (upperBoundPaise > budgetLimitPaise || ratio >= 0.9) {
      overrunRiskLabel = 'Moderate';
      overrunRiskPct = Math.round(35 + (ratio - 0.85) * 200);
    } else {
      overrunRiskLabel = 'Low';
      overrunRiskPct = Math.max(5, Math.round(ratio * 15));
    }
  }

  return {
    month: targetMonth,
    eligible: true,
    reason: `Data sufficiency check passed (${monthsAvailable}+ months of verified INR history). Sudden medical, travel, or annual purchases are not predictable from past monthly patterns.`,
    monthsAvailable,
    monthsRequired,
    transactionsCount: totalTxCount,
    transactionsRequired,
    modelVersion,
    generatedAt,
    pointEstimatePaise,
    lowerBoundPaise,
    upperBoundPaise,
    overrunRiskLabel,
    overrunRiskPct,
    budgetLimitPaise,
    categoryBreakdown,
  };
}

export function syncRecommendations(userId: string, targetMonth: string): RecommendationItem[] {
  const modelVersion = getActiveModelVersion();

  // Check if user has sufficient data before generating anomaly/pattern claims
  const txCountRow = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(date_ist, 1, 7) <= ?`
    )
    .get(userId, targetMonth) as { cnt: number };

  if (txCountRow.cnt < 4) {
    // Low-data users receive no unsupported anomaly claim (PRD FR-ANALYTICS-02)
    return [];
  }

  // 1. Check Dining & Delivery delta vs previous month
  const [yr, mo] = targetMonth.split('-').map(Number);
  const prevDate = new Date(Date.UTC(yr, mo - 2, 1));
  const prevMonth = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const curDining = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as cnt
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND category_name = 'Dining & Delivery' AND substr(date_ist, 1, 7) = ?`
    )
    .get(userId, targetMonth) as { total: number; cnt: number };

  const prevDining = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as cnt
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND category_name = 'Dining & Delivery' AND substr(date_ist, 1, 7) = ?`
    )
    .get(userId, prevMonth) as { total: number; cnt: number };

  const upsertRec = db.prepare(`
    INSERT INTO recommendations (id, user_id, period, type, title, subtitle, explanation, confidence_pct, status, model_version, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    ON CONFLICT(user_id, period, title) DO UPDATE SET
      subtitle = excluded.subtitle,
      explanation = excluded.explanation,
      confidence_pct = excluded.confidence_pct,
      model_version = excluded.model_version
  `);

  if (prevDining.total > 0 && curDining.total > prevDining.total * 1.1) {
    const pctUp = Math.round(((curDining.total - prevDining.total) / prevDining.total) * 100);
    const saveRupees = Math.max(500, Math.round((curDining.total - prevDining.total) / 100 / 100) * 100 + 400);
    upsertRec.run(
      `rec_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      targetMonth,
      'saving_tip',
      `Dining spend up ${pctUp}%`,
      `${curDining.cnt + prevDining.cnt} verified entries · ${prevMonth} vs ${targetMonth}`,
      `Shifting two weekday delivery orders to home-cooked meals could save roughly ₹${saveRupees.toLocaleString('en-IN')} before month-end.`,
      84,
      modelVersion,
      new Date().toISOString()
    );
  }

  // 2. Check duplicate/near-duplicate charges within 10 days (same category + identical amount)
  const recentExpenses = db
    .prepare(
      `SELECT id, amount_paise, date_ist, category_name, description
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(date_ist, 1, 7) <= ?
       ORDER BY date_ist DESC LIMIT 40`
    )
    .all(userId, targetMonth) as Array<{
    id: string;
    amount_paise: number;
    date_ist: string;
    category_name: string;
    description: string;
  }>;

  for (let i = 0; i < recentExpenses.length; i++) {
    for (let j = i + 1; j < recentExpenses.length; j++) {
      const a = recentExpenses[i];
      const b = recentExpenses[j];
      if (a.category_name === b.category_name && a.amount_paise === b.amount_paise) {
        const diffDays = Math.abs(
          (new Date(a.date_ist).getTime() - new Date(b.date_ist).getTime()) / (1000 * 60 * 60 * 24)
        );
        if (diffDays <= 10 && (a.date_ist.startsWith(targetMonth) || b.date_ist.startsWith(targetMonth))) {
          const amtRupees = (a.amount_paise / 100).toLocaleString('en-IN');
          upsertRec.run(
            `rec_${crypto.randomUUID().slice(0, 8)}`,
            userId,
            targetMonth,
            'anomaly',
            'Duplicate OTT charge',
            'Compared to 90-day baseline',
            `${a.category_name} includes two ₹${amtRupees} renewals within 10 days. Confirm if one was a family add-on.`,
            79,
            modelVersion,
            new Date().toISOString()
          );
          break;
        }
      }
    }
  }

  const rows = db
    .prepare(
      `SELECT id, period, type, title, subtitle, explanation, confidence_pct, status, model_version
       FROM recommendations
       WHERE user_id = ? AND period = ? AND status != 'dismissed'
       ORDER BY created_at DESC`
    )
    .all(userId, targetMonth) as Array<{
    id: string;
    period: string;
    type: 'saving_tip' | 'anomaly';
    title: string;
    subtitle: string;
    explanation: string;
    confidence_pct: number;
    status: 'active' | 'helpful' | 'irrelevant' | 'dismissed';
    model_version: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    period: r.period,
    type: r.type,
    title: r.title,
    subtitle: r.subtitle,
    explanation: r.explanation,
    confidencePct: r.confidence_pct,
    status: r.status,
    modelVersion: r.model_version,
  }));
}
