import crypto from 'node:crypto';
import type { BudgetCategoryLimit, BudgetSummary } from '../../src/types';
import { adminRepository } from '../repositories/adminRepository';
import { budgetRepository, notificationRepository } from '../repositories/budgetRepository';
import { transactionRepository } from '../repositories/ledgerRepository';
import { userRepository } from '../repositories/userRepository';
import { NotFoundError, ValidationError } from '../utils/errors';

export const budgetService = {
  getBudgetSummary(userId: string, month: string): BudgetSummary {
    const budgetRow = budgetRepository.findByMonth(userId, month);
    const totals = transactionRepository.getPostedMonthTotals(userId, month);
    const catSpentRows = transactionRepository.getPostedCategoryExpenses(userId, month);

    const catSpentMap = new Map<string, number>();
    for (const r of catSpentRows) catSpentMap.set(r.category_name, r.amount_paise);

    const overallLimitPaise = budgetRow?.overall_limit_paise ?? 0;
    const alertThresholdPct = budgetRow?.alert_threshold_pct ?? 85;
    const overallSpentPaise = totals.expense_paise;
    const utilizationPct =
      overallLimitPaise > 0
        ? Number(((overallSpentPaise / overallLimitPaise) * 100).toFixed(1))
        : 0;

    let categoryLimits: BudgetCategoryLimit[] = [];
    if (budgetRow) {
      const limRows = budgetRepository.listCategoryLimits(userId, budgetRow.id);
      categoryLimits = limRows.map((l) => {
        const spent = catSpentMap.get(l.category_name) ?? 0;
        const pct = l.limit_paise > 0 ? Number(((spent / l.limit_paise) * 100).toFixed(1)) : 0;
        const status: 'within' | 'warning' | 'over' =
          pct > 100 ? 'over' : pct >= alertThresholdPct ? 'warning' : 'within';
        return {
          id: l.id,
          categoryName: l.category_name,
          limitPaise: l.limit_paise,
          spentPaise: spent,
          utilizationPct: pct,
          status,
        };
      });
    }

    return {
      month,
      overallLimitPaise,
      overallSpentPaise,
      utilizationPct,
      alertThresholdPct,
      isAlertActive: overallLimitPaise > 0 && utilizationPct >= alertThresholdPct,
      categoryLimits,
    };
  },

  checkAndEmitBudgetAlerts(userId: string, month: string): void {
    const userRow = userRepository.findById(userId);
    if (!userRow || userRow.notif_budget_alerts === 0) return;

    const summary = this.getBudgetSummary(userId, month);
    const now = new Date().toISOString();

    if (summary.overallLimitPaise > 0 && summary.utilizationPct >= summary.alertThresholdPct) {
      notificationRepository.insertDeduplicated({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        type: 'budget_threshold',
        message: `Overall monthly spending has reached ${summary.utilizationPct}% of your configured ${month} budget limit.`,
        dedupKey: `bdg:${month}:${summary.alertThresholdPct}`,
        createdAt: now,
      });
    }

    for (const cat of summary.categoryLimits) {
      if (cat.utilizationPct > 100) {
        notificationRepository.insertDeduplicated({
          id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
          userId,
          type: 'category_overrun',
          message: `${cat.categoryName} spending has exceeded its ${month} category limit.`,
          dedupKey: `cat:${month}:${cat.categoryName}:over`,
          createdAt: now,
        });
      }
    }
  },

  setOverallBudget(
    userId: string,
    input: { month: string; limitPaise: number; alertThresholdPct: number }
  ) {
    budgetRepository.upsertOverallBudget({
      newId: `bdg_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      month: input.month,
      limitPaise: input.limitPaise,
      alertThresholdPct: input.alertThresholdPct,
      now: new Date().toISOString(),
    });
    this.checkAndEmitBudgetAlerts(userId, input.month);
    return { budget: this.getBudgetSummary(userId, input.month) };
  },

  setCategoryBudget(
    userId: string,
    input: { month: string; categoryName: string; limitPaise: number }
  ) {
    const cat = adminRepository.findCategoryByName(input.categoryName);
    if (!cat || cat.is_active === 0) {
      throw new ValidationError('Selected category is not available.');
    }

    budgetRepository.upsertCategoryLimit({
      newBudgetId: `bdg_${crypto.randomUUID().slice(0, 8)}`,
      newLimitId: `blim_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      month: input.month,
      categoryName: input.categoryName,
      limitPaise: input.limitPaise,
      now: new Date().toISOString(),
    });
    this.checkAndEmitBudgetAlerts(userId, input.month);
    return { budget: this.getBudgetSummary(userId, input.month) };
  },

  deleteCategoryLimit(userId: string, limitId: string) {
    const deleted = budgetRepository.deleteCategoryLimit(userId, limitId);
    if (!deleted) {
      throw new NotFoundError('Category limit not found.');
    }
    return { ok: true };
  },
};
