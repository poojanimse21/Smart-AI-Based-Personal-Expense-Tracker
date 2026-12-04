import { writeAuditLog } from '../db';
import { transactionRepository } from '../repositories/ledgerRepository';
import { formatMonthLabel } from '../utils/dateIst';

export function neutralizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const reportService = {
  getSummaries(userId: string, granularityRaw: unknown) {
    const granularity =
      granularityRaw === 'daily' ||
      granularityRaw === 'weekly' ||
      granularityRaw === 'yearly'
        ? granularityRaw
        : 'monthly';

    const rows = transactionRepository.getPostedSummariesByGranularity(userId, granularity);
    const summaries = rows.map((r) => {
      const net = r.income_paise - r.expense_paise;
      const rate =
        r.income_paise > 0 ? Number(((net / r.income_paise) * 100).toFixed(1)) : 0;
      let label = r.period_key;
      if (granularity === 'monthly' && /^\d{4}-\d{2}$/.test(r.period_key)) {
        const [y] = r.period_key.split('-');
        label = `${formatMonthLabel(r.period_key)} ${y}`;
      } else if (granularity === 'yearly') {
        label = `FY ${r.period_key}`;
      }
      return {
        periodKey: r.period_key,
        label,
        incomePaise: r.income_paise,
        expensePaise: r.expense_paise,
        netPaise: net,
        savingsRatePct: rate,
      };
    });

    return { granularity, summaries };
  },

  exportCsv(userId: string): string {
    const txs = transactionRepository.listAllForUser(userId);
    const header = [
      'Date (IST)',
      'Type',
      'Description',
      'Category',
      'Method',
      'Amount (INR)',
      'Status',
    ];
    const lines = [header.map(neutralizeCsvCell).join(',')];

    for (const tx of txs) {
      const amt = (tx.amount_paise / 100).toFixed(2);
      lines.push(
        [
          tx.date_ist,
          tx.type,
          tx.description,
          tx.category_name,
          tx.payment_method,
          amt,
          tx.status,
        ]
          .map((v) => neutralizeCsvCell(String(v)))
          .join(',')
      );
    }

    writeAuditLog({
      actorId: userId,
      action: `EXPORT_JOB ${userId}`,
      targetType: 'export',
      targetId: userId,
      outcome: 'SUCCESS',
      metadata: { rowCount: txs.length },
    });

    return lines.join('\r\n');
  },
};
