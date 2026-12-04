import crypto from 'node:crypto';
import type { PaymentMethod, TransactionType } from '../../src/types';
import { adminRepository } from '../repositories/adminRepository';
import { recurringRepository } from '../repositories/ledgerRepository';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import { budgetService } from './budgetService';

export const recurringService = {
  listTemplates(userId: string) {
    const rows = recurringRepository.listActive(userId);
    return {
      templates: rows.map((r) => ({
        id: r.id,
        type: r.type,
        amountPaise: r.amount_paise,
        description: r.description,
        categoryName: r.category_name,
        paymentMethod: r.payment_method,
        frequency: r.frequency,
        nextDueDate: r.next_due_date,
        lastPostedDate: r.last_posted_date,
        isActive: r.is_active === 1,
      })),
    };
  },

  createTemplate(
    userId: string,
    input: {
      type: TransactionType;
      amountPaise: number;
      description: string;
      categoryName: string;
      paymentMethod: PaymentMethod;
      frequency: 'monthly' | 'weekly';
      nextDueDate: string;
    }
  ) {
    const cat = adminRepository.findCategoryByName(input.categoryName);
    if (!cat || cat.is_active === 0) {
      throw new ValidationError('Selected category is not active or does not exist.');
    }

    const id = `rec_${crypto.randomUUID().slice(0, 8)}`;
    recurringRepository.create({
      id,
      userId,
      type: input.type,
      amountPaise: input.amountPaise,
      description: input.description,
      categoryName: input.categoryName,
      paymentMethod: input.paymentMethod,
      frequency: input.frequency,
      nextDueDate: input.nextDueDate,
      createdAt: new Date().toISOString(),
    });
    return { ok: true, id };
  },

  postDueTemplate(userId: string, id: string) {
    const tpl = recurringRepository.findActiveById(userId, id);
    if (!tpl) {
      throw new NotFoundError('Recurring template not found.');
    }
    if (tpl.last_posted_date === tpl.next_due_date) {
      throw new ConflictError('This recurring reminder has already been posted for its due date.');
    }

    const due = new Date(`${tpl.next_due_date}T00:00:00Z`);
    if (tpl.frequency === 'weekly') {
      due.setUTCDate(due.getUTCDate() + 7);
    } else {
      due.setUTCMonth(due.getUTCMonth() + 1);
    }
    const nextDueDate = due.toISOString().slice(0, 10);
    const txId = `tx_${crypto.randomUUID().slice(0, 10)}`;

    recurringRepository.postDueEntry({
      userId,
      template: tpl,
      txId,
      nextDueDate,
      modelVersion: adminRepository.getActiveModelVersion(),
      now: new Date().toISOString(),
    });

    if (tpl.type === 'expense') {
      budgetService.checkAndEmitBudgetAlerts(userId, tpl.next_due_date.slice(0, 7));
    }

    return { ok: true, transactionId: txId, nextDueDate };
  },

  deleteTemplate(userId: string, id: string) {
    const deleted = recurringRepository.deleteById(userId, id);
    if (!deleted) {
      throw new NotFoundError('Recurring template not found.');
    }
    return { ok: true };
  },
};
