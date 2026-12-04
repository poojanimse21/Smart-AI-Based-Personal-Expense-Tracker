import type { PaymentMethod, TransactionType } from '../../src/types';
import { getCurrentIstDate, isValidCalendarDate, isValidYearMonth } from '../utils/dateIst';
import { BadRequestError, ValidationError } from '../utils/errors';

export const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'UPI',
  'Debit Card',
  'Credit Card',
  'NEFT',
  'IMPS',
  'Cash',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_AMOUNT_RUPEES = 100_000_000;

export function validateEmail(raw: unknown): string {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw new ValidationError('Enter a valid email address.', [
      { field: 'email', message: 'Valid email address required.' },
    ]);
  }
  return email;
}

export function validateRegisterInput(body: Record<string, unknown>) {
  const email = validateEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length < 10 || password.length > 128) {
    throw new ValidationError('Password must be between 10 and 128 characters long.', [
      { field: 'password', message: 'Password must be 10–128 characters.' },
    ]);
  }
  const displayName =
    typeof body?.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 60)
      : email.split('@')[0] || 'RupeeLedger User';

  return { email, password, displayName };
}

export function validateLoginInput(body: Record<string, unknown>) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    throw new BadRequestError('Email and password are required.');
  }
  return { email, password };
}

export function validateResetConfirmInput(body: Record<string, unknown>) {
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (!token || newPassword.length < 10 || newPassword.length > 128) {
    throw new ValidationError('Valid reset token and password (min 10 characters) are required.');
  }
  return { token, newPassword };
}

export function validateProfileUpdateInput(body: Record<string, unknown>) {
  const displayName =
    typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
  if (!displayName) {
    throw new ValidationError('Display name is required.', [
      { field: 'displayName', message: 'Display name cannot be empty.' },
    ]);
  }
  const notifBudgetAlerts =
    typeof body?.notifBudgetAlerts === 'boolean' ? (body.notifBudgetAlerts ? 1 : 0) : undefined;
  const notifWeeklySummary =
    typeof body?.notifWeeklySummary === 'boolean' ? (body.notifWeeklySummary ? 1 : 0) : undefined;
  return { displayName, notifBudgetAlerts, notifWeeklySummary };
}

function parsePaymentMethod(raw: unknown, fallback: PaymentMethod = 'UPI'): PaymentMethod {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'string' && VALID_PAYMENT_METHODS.has(raw as PaymentMethod)) {
    return raw as PaymentMethod;
  }
  throw new ValidationError('Unsupported payment method.');
}

function parseAmountPaise(raw: unknown): number {
  const amountRupees = Number(raw);
  if (!Number.isFinite(amountRupees) || amountRupees <= 0 || amountRupees > MAX_AMOUNT_RUPEES) {
    throw new ValidationError('Amount must be between ₹1 and ₹10,00,00,000.', [
      { field: 'amount', message: 'Amount out of allowed INR bounds.' },
    ]);
  }
  const paise = Math.round(amountRupees * 100);
  if (paise < 1) {
    throw new ValidationError('Amount must be at least ₹0.01.');
  }
  return paise;
}

export function validateCreateTransactionInput(body: Record<string, unknown>) {
  if (body?.type !== undefined && body.type !== 'expense' && body.type !== 'income') {
    throw new ValidationError('Transaction type must be expense or income.');
  }
  const type: TransactionType = body?.type === 'income' ? 'income' : 'expense';
  const amountPaise = parseAmountPaise(body?.amount);
  const dateIst =
    typeof body?.dateIst === 'string' && body.dateIst.trim()
      ? body.dateIst.trim()
      : getCurrentIstDate();

  if (!isValidCalendarDate(dateIst)) {
    throw new ValidationError('Date must be a valid YYYY-MM-DD (IST) calendar date.', [
      { field: 'dateIst', message: 'Invalid calendar date.' },
    ]);
  }

  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (!description || description.length > 200) {
    throw new ValidationError('Description is required (max 200 characters).', [
      { field: 'description', message: 'Description must be 1–200 characters.' },
    ]);
  }

  const categoryName = typeof body?.categoryName === 'string' ? body.categoryName.trim() : '';
  if (!categoryName || categoryName.length > 80) {
    throw new ValidationError('Category is required.', [
      { field: 'categoryName', message: 'Valid category is required.' },
    ]);
  }

  const paymentMethod = parsePaymentMethod(body?.paymentMethod, 'UPI');
  const aiSuggestedCategory =
    typeof body?.aiSuggestedCategory === 'string' ? body.aiSuggestedCategory.trim().slice(0, 80) : null;
  const aiConfidence =
    typeof body?.aiConfidence === 'number' && Number.isFinite(body.aiConfidence)
      ? Math.min(1, Math.max(0, body.aiConfidence))
      : null;
  const aiModelVersion =
    typeof body?.aiModelVersion === 'string' && body.aiModelVersion.trim()
      ? body.aiModelVersion.trim().slice(0, 40)
      : 'v1.4.2';

  return {
    type,
    amountPaise,
    dateIst,
    description,
    categoryName,
    paymentMethod,
    aiSuggestedCategory,
    aiConfidence,
    aiModelVersion,
  };
}

export function validateUpdateTransactionInput(
  body: Record<string, unknown>,
  existing: {
    type: TransactionType;
    amount_paise: number;
    date_ist: string;
    description: string;
    category_name: string;
    payment_method: PaymentMethod;
  }
) {
  if (body?.type !== undefined && body.type !== 'expense' && body.type !== 'income') {
    throw new ValidationError('Transaction type must be expense or income.');
  }
  const type: TransactionType =
    body?.type === 'income' ? 'income' : body?.type === 'expense' ? 'expense' : existing.type;

  const amountPaise =
    body?.amount !== undefined ? parseAmountPaise(body.amount) : existing.amount_paise;

  const dateIst =
    typeof body?.dateIst === 'string' ? body.dateIst.trim() : existing.date_ist;
  if (!isValidCalendarDate(dateIst)) {
    throw new ValidationError('Invalid date format.');
  }

  const description =
    typeof body?.description === 'string' ? body.description.trim() : existing.description;
  const categoryName =
    typeof body?.categoryName === 'string' ? body.categoryName.trim() : existing.category_name;
  if (!description || description.length > 200 || !categoryName || categoryName.length > 80) {
    throw new ValidationError('Description and category are required.');
  }

  const paymentMethod =
    body?.paymentMethod !== undefined
      ? parsePaymentMethod(body.paymentMethod, existing.payment_method)
      : existing.payment_method;

  return { type, amountPaise, dateIst, description, categoryName, paymentMethod };
}

export function validateCreateRecurringInput(body: Record<string, unknown>) {
  if (body?.type !== undefined && body.type !== 'expense' && body.type !== 'income') {
    throw new ValidationError('Transaction type must be expense or income.');
  }
  const type: TransactionType = body?.type === 'income' ? 'income' : 'expense';
  const amountPaise = parseAmountPaise(body?.amount);
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const categoryName = typeof body?.categoryName === 'string' ? body.categoryName.trim() : '';
  if (!description || description.length > 200 || !categoryName || categoryName.length > 80) {
    throw new ValidationError('Valid amount, description, and category are required.');
  }
  const paymentMethod = parsePaymentMethod(body?.paymentMethod, 'UPI');
  const frequency: 'monthly' | 'weekly' = body?.frequency === 'weekly' ? 'weekly' : 'monthly';
  const nextDueDate =
    typeof body?.nextDueDate === 'string' && body.nextDueDate.trim()
      ? body.nextDueDate.trim()
      : getCurrentIstDate();
  if (!isValidCalendarDate(nextDueDate)) {
    throw new ValidationError('Next due date must be a valid YYYY-MM-DD (IST) calendar date.');
  }

  return { type, amountPaise, description, categoryName, paymentMethod, frequency, nextDueDate };
}

export function validateMonthParam(raw: unknown, fallback = '2026-12'): string {
  if (typeof raw === 'string' && isValidYearMonth(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export function validateOverallBudgetInput(body: Record<string, unknown>) {
  const month = validateMonthParam(body?.month, '2026-12');
  const overallLimitRupees = Number(body?.overallLimit);
  if (!Number.isFinite(overallLimitRupees) || overallLimitRupees <= 0 || overallLimitRupees > MAX_AMOUNT_RUPEES) {
    throw new ValidationError('Overall monthly budget limit must be a positive amount.');
  }
  const limitPaise = Math.round(overallLimitRupees * 100);
  const rawThreshold = body?.alertThresholdPct ?? 85;
  const thresholdNum = Number(rawThreshold);
  const alertThresholdPct = Number.isFinite(thresholdNum)
    ? Math.min(100, Math.max(50, Math.round(thresholdNum)))
    : 85;

  return { month, limitPaise, alertThresholdPct };
}

export function validateCategoryBudgetInput(body: Record<string, unknown>) {
  const month = validateMonthParam(body?.month, '2026-12');
  const categoryName = typeof body?.categoryName === 'string' ? body.categoryName.trim() : '';
  const limitRupees = Number(body?.limit);
  if (!categoryName || categoryName.length > 80 || !Number.isFinite(limitRupees) || limitRupees <= 0 || limitRupees > MAX_AMOUNT_RUPEES) {
    throw new ValidationError('Category name and positive limit are required.');
  }
  return { month, categoryName, limitPaise: Math.round(limitRupees * 100) };
}

export function validateRecommendationFeedbackInput(body: Record<string, unknown>) {
  const status = body?.status;
  if (status !== 'helpful' && status !== 'irrelevant' && status !== 'dismissed') {
    throw new ValidationError('Invalid feedback status.');
  }
  return status as 'helpful' | 'irrelevant' | 'dismissed';
}

export function validateTenantStatusInput(body: Record<string, unknown>) {
  const nextStatus: 'active' | 'suspended' | null =
    body?.status === 'suspended' ? 'suspended' : body?.status === 'active' ? 'active' : null;
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!nextStatus || reason.length < 3 || reason.length > 300) {
    throw new ValidationError(
      'A valid status and mandatory reason code (3–300 characters) are required.'
    );
  }
  return { nextStatus, reason };
}
