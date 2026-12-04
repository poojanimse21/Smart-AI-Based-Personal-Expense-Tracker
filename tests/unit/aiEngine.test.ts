import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

let dbMod: typeof import('../../server/db');
let aiMod: typeof import('../../server/aiEngine');

describe('Local AI Engine', () => {
  before(async () => {
    dbMod = await import('../../server/db');
    aiMod = await import('../../server/aiEngine');
    dbMod.initSchema();
    dbMod.seedInitialData();
  });

  it('categorizes recognized Indian commerce descriptions with high confidence', () => {
    const res = aiMod.suggestCategoryLocal('usr_9041_pune', 'Swiggy Biryani Dinner', 'expense');
    assert.equal(res.suggestedCategory, 'Dining & Delivery');
    assert.equal(res.isLowConfidence, false);
    assert.ok(res.confidence >= 0.85);
  });

  it('falls back to manual selection for unknown descriptions', () => {
    const res = aiMod.suggestCategoryLocal('usr_9041_pune', 'Xyzzy Qwerty 123', 'expense');
    assert.equal(res.suggestedCategory, null);
    assert.equal(res.isLowConfidence, true);
  });

  it('enforces cold-start gate on forecasts for low-history users', () => {
    dbMod.db
      .prepare(
        `INSERT OR IGNORE INTO users (id, email, password_hash, display_name, role, status, plan_tier, currency, timezone, is_demo, created_at)
         VALUES ('usr_cold_1', 'cold@example.in', 'hash', 'Cold User', 'user', 'active', 'FREE_TIER', 'INR', 'Asia/Kolkata', 0, '2026-12-01T00:00:00Z')`
      )
      .run();

    const forecast = aiMod.computeMonthlyForecast('usr_cold_1', '2026-12');
    assert.equal(forecast.eligible, false);
    assert.equal(forecast.pointEstimatePaise, null);
    assert.equal(forecast.categoryBreakdown.length, 0);

    const recs = aiMod.syncRecommendations('usr_cold_1', '2026-12');
    assert.deepEqual(recs, []);
  });

  it('produces bounded forecast for seeded user with >= 3 months and >= 8 transactions', () => {
    const forecast = aiMod.computeMonthlyForecast('usr_9041_pune', '2026-12');
    assert.equal(forecast.eligible, true);
    assert.ok(forecast.pointEstimatePaise !== null && forecast.pointEstimatePaise > 0);
    assert.ok(forecast.lowerBoundPaise !== null && forecast.upperBoundPaise !== null);
    assert.ok(forecast.lowerBoundPaise <= forecast.pointEstimatePaise);
    assert.ok(forecast.pointEstimatePaise <= forecast.upperBoundPaise);
  });
});
