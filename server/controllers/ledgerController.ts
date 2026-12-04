import type { Request, Response } from 'express';
import { recurringService } from '../services/recurringService';
import { transactionService } from '../services/transactionService';
import {
  validateCreateRecurringInput,
  validateCreateTransactionInput,
  validateUpdateTransactionInput,
} from '../validators';

export const ledgerController = {
  listCategories(_req: Request, res: Response): void {
    res.json(transactionService.listActiveCategories());
  },

  listTransactions(req: Request, res: Response): void {
    const result = transactionService.listTransactions(req.auth!.userId, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      month: typeof req.query.month === 'string' ? req.query.month : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
    });
    res.json(result);
  },

  createTransaction(req: Request, res: Response): void {
    const rawKey = req.headers['idempotency-key'];
    const idempotencyKey =
      typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim().slice(0, 128) : null;
    const input = validateCreateTransactionInput(req.body ?? {});
    const result = transactionService.createTransaction(
      req.auth!.userId,
      input,
      idempotencyKey
    );
    if (result.deduplicated) {
      res.status(200).json(result);
      return;
    }
    res.status(201).json({ transaction: result.transaction });
  },

  updateTransaction(req: Request, res: Response): void {
    const existing = transactionService.findOwnedTransaction(req.auth!.userId, req.params.id);
    const input = validateUpdateTransactionInput(req.body ?? {}, existing);
    const result = transactionService.updateTransaction(
      req.auth!.userId,
      req.params.id,
      input,
      existing
    );
    res.json(result);
  },

  deleteTransaction(req: Request, res: Response): void {
    res.json(transactionService.deleteTransaction(req.auth!.userId, req.params.id));
  },

  listRecurring(req: Request, res: Response): void {
    res.json(recurringService.listTemplates(req.auth!.userId));
  },

  createRecurring(req: Request, res: Response): void {
    const input = validateCreateRecurringInput(req.body ?? {});
    const result = recurringService.createTemplate(req.auth!.userId, input);
    res.status(201).json(result);
  },

  postRecurring(req: Request, res: Response): void {
    res.json(recurringService.postDueTemplate(req.auth!.userId, req.params.id));
  },

  deleteRecurring(req: Request, res: Response): void {
    res.json(recurringService.deleteTemplate(req.auth!.userId, req.params.id));
  },
};
