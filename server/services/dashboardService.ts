import type {
  CategoryBreakdownItem,
  DashboardPayload,
  MonthlyCashFlowItem,
} from '../../src/types';
import { computeMonthlyForecast, syncRecommendations } from '../aiEngine';
import { notificationRepository } from '../repositories/budgetRepository';
import { transactionRepository } from '../repositories/ledgerRepository';
import { mapTxRow } from '../repositories/mappers';
import { formatMonthLabel, getPreviousMonth, getTrailingMonths } from '../utils/dateIst';
import { budgetService } from './budgetService';

export const dashboardService = {
  getDashboard(userId: string, period: string): DashboardPayload {
    const distinctMonths = transactionRepository.getDistinctMonths(userId);
    const periodSet = new Set<string>(['2026-12', '2026-11', '2026-10', ...distinctMonths]);
    const availablePeriods = Array.from(periodSet).sort((a, b) => b.localeCompare(a));

    const sums = transactionRepository.getPostedMonthTotals(userId, period);
    const incomePaise = sums.income_paise;
    const expensePaise = sums.expense_paise;
    const balancePaise = incomePaise - expensePaise;
    const savingsRatePct =
      incomePaise > 0 ? Number((((incomePaise - expensePaise) / incomePaise) * 100).toFixed(1)) : 0;

    const prevMonth = getPreviousMonth(period);
    const prevSum = transactionRepository.getPostedMonthTotals(userId, prevMonth);
    const expenseDeltaPct =
      prevSum.expense_paise > 0
        ? Number((((expensePaise - prevSum.expense_paise) / prevSum.expense_paise) * 100).toFixed(1))
        : null;

    const catRows = transactionRepository.getPostedCategoryExpenses(userId, period);
    const categoryBreakdown: CategoryBreakdownItem[] = catRows.map((c) => ({
      categoryName: c.category_name,
      amountPaise: c.amount_paise,
      percentage: expensePaise > 0 ? Number(((c.amount_paise / expensePaise) * 100).toFixed(1)) : 0,
    }));

    const trailingMonths = getTrailingMonths(period, 6);
    const sixMonthTrend: MonthlyCashFlowItem[] = trailingMonths.map((ym) => {
      const mSum = transactionRepository.getPostedMonthTotals(userId, ym);
      const net = mSum.income_paise - mSum.expense_paise;
      return {
        month: ym,
        label: formatMonthLabel(ym),
        incomePaise: mSum.income_paise,
        expensePaise: mSum.expense_paise,
        netPaise: net,
        savingsRate: mSum.income_paise > 0 ? Number(((net / mSum.income_paise) * 100).toFixed(1)) : 0,
      };
    });

    const recentRows = transactionRepository.listRecentByMonth(userId, period, 8);
    const budget = budgetService.getBudgetSummary(userId, period);
    const forecast = computeMonthlyForecast(userId, period);
    const recommendations = syncRecommendations(userId, period);
    const notifications = notificationRepository.listRecent(userId, 10);

    return {
      period,
      availablePeriods,
      incomePaise,
      expensePaise,
      balancePaise,
      savingsRatePct,
      expenseDeltaPct,
      prevPeriodLabel: formatMonthLabel(prevMonth),
      categoryBreakdown,
      sixMonthTrend,
      recentTransactions: recentRows.map(mapTxRow),
      budget,
      forecast,
      recommendations,
      notifications: notifications.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        isRead: n.is_read === 1,
        createdAt: n.created_at,
      })),
    };
  },
};
