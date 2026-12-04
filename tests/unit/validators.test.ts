import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { neutralizeCsvCell } from '../../server/services/reportService';
import { isValidCalendarDate, isValidYearMonth } from '../../server/utils/dateIst';
import { ValidationError } from '../../server/utils/errors';
import {
  validateCreateTransactionInput,
  validateOverallBudgetInput,
  validateRegisterInput,
  validateTenantStatusInput,
} from '../../server/validators';

describe('Date & Input Validators', () => {
  it('validates real calendar dates and rejects impossible dates', () => {
    assert.equal(isValidCalendarDate('2026-12-04'), true);
    assert.equal(isValidCalendarDate('2024-02-29'), true);
    assert.equal(isValidCalendarDate('2026-02-29'), false);
    assert.equal(isValidCalendarDate('2026-02-31'), false);
    assert.equal(isValidCalendarDate('2026-13-01'), false);
    assert.equal(isValidYearMonth('2026-12'), true);
    assert.equal(isValidYearMonth('2026-13'), false);
  });

  it('rejects invalid registration credentials', () => {
    assert.throws(
      () => validateRegisterInput({ email: 'not-an-email', password: 'longpassword123' }),
      ValidationError
    );
    assert.throws(
      () => validateRegisterInput({ email: 'user@example.in', password: 'short' }),
      ValidationError
    );
  });

  it('converts INR rupees to exact integer paise and enforces bounds', () => {
    const parsed = validateCreateTransactionInput({
      type: 'expense',
      amount: 199.99,
      dateIst: '2026-12-01',
      description: 'Swiggy lunch',
      categoryName: 'Dining & Delivery',
      paymentMethod: 'UPI',
    });
    assert.equal(parsed.amountPaise, 19999);
    assert.equal(parsed.type, 'expense');

    assert.throws(
      () =>
        validateCreateTransactionInput({
          amount: -50,
          dateIst: '2026-12-01',
          description: 'Negative',
          categoryName: 'Groceries',
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateCreateTransactionInput({
          amount: 100,
          dateIst: '2026-02-30',
          description: 'Bad date',
          categoryName: 'Groceries',
        }),
      ValidationError
    );
  });

  it('clamps budget alert threshold between 50 and 100', () => {
    const low = validateOverallBudgetInput({ month: '2026-12', overallLimit: 10000, alertThresholdPct: 10 });
    const high = validateOverallBudgetInput({ month: '2026-12', overallLimit: 10000, alertThresholdPct: 150 });
    assert.equal(low.alertThresholdPct, 50);
    assert.equal(high.alertThresholdPct, 100);
  });

  it('enforces mandatory reason on tenant status changes', () => {
    assert.throws(
      () => validateTenantStatusInput({ status: 'suspended', reason: 'ab' }),
      ValidationError
    );
    const valid = validateTenantStatusInput({ status: 'suspended', reason: 'Velocity review' });
    assert.equal(valid.nextStatus, 'suspended');
  });

  it('neutralizes CSV formula injection prefixes', () => {
    assert.equal(neutralizeCsvCell('=CMD()'), `"'=CMD()"`);
    assert.equal(neutralizeCsvCell('+SUM(A1)'), `"'+SUM(A1)"`);
    assert.equal(neutralizeCsvCell('-100'), `"'-100"`);
    assert.equal(neutralizeCsvCell('@evil'), `"'@evil"`);
    assert.equal(neutralizeCsvCell('Normal "Text"'), `"Normal ""Text"""`);
  });
});
