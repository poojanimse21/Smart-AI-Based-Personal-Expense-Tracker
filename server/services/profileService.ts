import { verifyPassword, writeAuditLog } from '../db';
import { budgetRepository } from '../repositories/budgetRepository';
import { transactionRepository } from '../repositories/ledgerRepository';
import { mapTxRow, mapUserRow } from '../repositories/mappers';
import { userRepository } from '../repositories/userRepository';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../utils/errors';

export const profileService = {
  updateProfile(
    userId: string,
    input: { displayName: string; notifBudgetAlerts?: number; notifWeeklySummary?: number }
  ) {
    const current = userRepository.findById(userId);
    if (!current) {
      throw new NotFoundError('Account not found.');
    }

    const updated = userRepository.updateProfile(userId, {
      displayName: input.displayName,
      notifBudgetAlerts: input.notifBudgetAlerts ?? current.notif_budget_alerts,
      notifWeeklySummary: input.notifWeeklySummary ?? current.notif_weekly_summary,
    });
    return { user: mapUserRow(updated) };
  },

  exportAccountData(userId: string, password?: string) {
    const userRow = userRepository.findById(userId);
    if (!userRow) {
      throw new NotFoundError('Account not found.');
    }

    if (userRow.is_demo === 0) {
      if (!password || !verifyPassword(password, userRow.password_hash)) {
        throw new UnauthorizedError('Please enter your current password to verify export.');
      }
    }

    const txs = transactionRepository.listAllForUser(userId);
    const budgets = budgetRepository.listAllForUser(userId);

    writeAuditLog({
      actorId: userId,
      action: `EXPORT_JOB ${userId}`,
      targetType: 'export',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    return {
      exportedAt: new Date().toISOString(),
      account: mapUserRow(userRow),
      transactions: txs.map(mapTxRow),
      budgets,
    };
  },

  deleteAccount(userId: string, password: string) {
    const userRow = userRepository.findById(userId);
    if (!userRow) {
      throw new NotFoundError('Account not found.');
    }

    if (userRow.is_demo === 1) {
      throw new BadRequestError(
        'The shared sample workspace cannot be permanently deleted. Register a personal account to test permanent deletion.'
      );
    }

    if (!password || !verifyPassword(password, userRow.password_hash)) {
      throw new UnauthorizedError(
        'Re-authentication failed. Enter your password to confirm deletion.'
      );
    }

    userRepository.purgeAccount(userId);
    writeAuditLog({
      actorId: userId,
      action: `ACCOUNT_PURGE ${userId}`,
      targetType: 'user',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    return {
      ok: true,
      message: 'Your account and all isolated ledger records have been purged.',
    };
  },
};
