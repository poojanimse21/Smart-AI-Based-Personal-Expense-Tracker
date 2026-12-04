import crypto from 'node:crypto';
import type { PaymentMethod, TransactionType } from '../../src/types';
import { adminRepository } from '../repositories/adminRepository';
import { transactionRepository } from '../repositories/ledgerRepository';
import { mapTxRow, type TxDbRow } from '../repositories/mappers';
import { getCurrentIstDate } from '../utils/dateIst';
import { NotFoundError, ValidationError } from '../utils/errors';
import { budgetService } from './budgetService';

export const transactionService = {
  listActiveCategories() {
    const rows = adminRepository.listActiveCategories();
    return {
      categories: rows.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        isActive: r.is_active === 1,
        displayOrder: r.display_order,
      })),
    };
  },

  listTransactions(
    userId: string,
    query: {
      search?: string;
      type?: string;
      category?: string;
      month?: string;
      sort?: string;
    }
  ) {
    const rows = transactionRepository.listFiltered(userId, query);
    const search = query.search?.trim().toLowerCase() ?? '';
    const mapped = rows
      .map(mapTxRow)
      .filter((tx) => {
        if (!search) return true;
        return (
          tx.description.toLowerCase().includes(search) ||
          tx.categoryName.toLowerCase().includes(search) ||
          tx.paymentMethod.toLowerCase().includes(search)
        );
      });
    return { transactions: mapped };
  },

  createTransaction(
    userId: string,
    input: {
      type: TransactionType;
      amountPaise: number;
      dateIst: string;
      description: string;
      categoryName: string;
      paymentMethod: PaymentMethod;
      aiSuggestedCategory: string | null;
      aiConfidence: number | null;
      aiModelVersion: string | null;
    },
    idempotencyKey: string | null
  ) {
    if (idempotencyKey) {
      const existing = transactionRepository.findByIdempotencyKey(userId, idempotencyKey);
      if (existing) {
        return { transaction: mapTxRow(existing), deduplicated: true };
      }
    }

    const cat = adminRepository.findCategoryByName(input.categoryName);
    if (!cat || cat.is_active === 0) {
      throw new ValidationError('Selected category is not active or does not exist.');
    }

    const status = input.dateIst > getCurrentIstDate() ? 'scheduled' : 'posted';
    const aiOverridden =
      input.aiSuggestedCategory && input.aiSuggestedCategory !== input.categoryName ? 1 : 0;

    const created = transactionRepository.create({
      id: `tx_${crypto.randomUUID().slice(0, 10)}`,
      userId,
      type: input.type,
      amountPaise: input.amountPaise,
      dateIst: input.dateIst,
      description: input.description,
      categoryName: input.categoryName,
      paymentMethod: input.paymentMethod,
      aiSuggestedCategory: input.aiSuggestedCategory,
      aiConfidence: input.aiConfidence,
      aiModelVersion: input.aiModelVersion,
      aiOverridden,
      idempotencyKey,
      status,
      now: new Date().toISOString(),
    });

    if (input.type === 'expense' && status === 'posted') {
      budgetService.checkAndEmitBudgetAlerts(userId, input.dateIst.slice(0, 7));
    }

    return { transaction: mapTxRow(created), deduplicated: false };
  },

  findOwnedTransaction(userId: string, txId: string) {
    const existing = transactionRepository.findById(userId, txId);
    if (!existing) {
      throw new NotFoundError('Transaction not found.');
    }
    return existing;
  },

  updateTransaction(
    userId: string,
    txId: string,
    input: {
      type: TransactionType;
      amountPaise: number;
      dateIst: string;
      description: string;
      categoryName: string;
      paymentMethod: PaymentMethod;
    },
    existing: TxDbRow
  ) {
    const cat = adminRepository.findCategoryByName(input.categoryName);
    if (!cat) {
      throw new ValidationError('Selected category does not exist.');
    }

    const aiOverridden =
      existing.ai_suggested_category && existing.ai_suggested_category !== input.categoryName
        ? 1
        : existing.ai_overridden;
    const status = input.dateIst > getCurrentIstDate() ? 'scheduled' : 'posted';

    const updated = transactionRepository.update(userId, txId, {
      ...input,
      aiOverridden,
      status,
      updatedAt: new Date().toISOString(),
    });

    if (input.type === 'expense' && status === 'posted') {
      budgetService.checkAndEmitBudgetAlerts(userId, input.dateIst.slice(0, 7));
    }

    return { transaction: mapTxRow(updated) };
  },

  deleteTransaction(userId: string, txId: string) {
    const deleted = transactionRepository.deleteById(userId, txId);
    if (!deleted) {
      throw new NotFoundError('Transaction not found.');
    }
    return { ok: true };
  },
};
