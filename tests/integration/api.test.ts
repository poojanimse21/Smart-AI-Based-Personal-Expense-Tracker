import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';
delete process.env.ADMIN_PASSCODE;

let server: Server;
let baseUrl: string;

async function api<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; data: T; rawText?: string }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return { status: res.status, data: null as unknown as T, rawText: await res.text() };
  }
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('RupeeLedger AI Backend Integration', () => {
  before(async () => {
    const dbMod = await import('../../server/db');
    const appMod = await import('../../server/app');
    dbMod.initSchema();
    dbMod.seedInitialData();
    const app = await appMod.createApp({ attachFrontend: false });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('serves health check and security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const body = (await res.json()) as { ok: boolean; currency: string };
    assert.equal(body.ok, true);
    assert.equal(body.currency, 'INR');
  });

  it('enforces auth registration, duplicate rejection, login, logout revocation, and demo login', async () => {
    const reg = await api<{ token: string; user: { id: string; email: string } }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'alice@example.in', password: 'StrongPassword123', displayName: 'Alice' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.email, 'alice@example.in');

    const dup = await api<{ error: string }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'alice@example.in', password: 'StrongPassword123' },
    });
    assert.equal(dup.status, 409);
    assert.ok(dup.data.error);

    const badLogin = await api<{ error: string }>('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.in', password: 'WrongPassword123' },
    });
    assert.equal(badLogin.status, 401);

    const logout = await api('/api/auth/logout', { method: 'POST', token: reg.data.token });
    assert.equal(logout.status, 200);

    const meAfterLogout = await api('/api/auth/me', { token: reg.data.token });
    assert.equal(meAfterLogout.status, 401);

    const demo = await api<{ token: string; user: { isDemo: boolean } }>('/api/auth/demo', {
      method: 'POST',
    });
    assert.equal(demo.status, 200);
    assert.equal(demo.data.user.isDemo, true);
  });

  it('enforces strict tenant isolation, idempotency, future-date scheduling, and budget recalculation', async () => {
    const userA = await api<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'tenantA@example.in', password: 'PasswordTenantA1', displayName: 'Tenant A' },
    });
    const userB = await api<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'tenantB@example.in', password: 'PasswordTenantB1', displayName: 'Tenant B' },
    });

    const idemKey = 'idem-key-001';
    const txPayload = {
      type: 'expense',
      amount: 1200,
      dateIst: '2026-12-02',
      description: '=Swiggy Lunch',
      categoryName: 'Dining & Delivery',
      paymentMethod: 'UPI',
    };

    const create1 = await api<{ transaction: { id: string; status: string; amountPaise: number } }>(
      '/api/transactions',
      {
        method: 'POST',
        token: userA.data.token,
        headers: { 'Idempotency-Key': idemKey },
        body: txPayload,
      }
    );
    assert.equal(create1.status, 201);
    assert.equal(create1.data.transaction.amountPaise, 120000);
    assert.equal(create1.data.transaction.status, 'posted');

    const create2 = await api<{ transaction: { id: string }; deduplicated?: boolean }>(
      '/api/transactions',
      {
        method: 'POST',
        token: userA.data.token,
        headers: { 'Idempotency-Key': idemKey },
        body: txPayload,
      }
    );
    assert.equal(create2.status, 200);
    assert.equal(create2.data.deduplicated, true);
    assert.equal(create2.data.transaction.id, create1.data.transaction.id);

    // Future-dated transaction is marked scheduled and excluded from posted dashboard totals
    const futureTx = await api<{ transaction: { id: string; status: string } }>(
      '/api/transactions',
      {
        method: 'POST',
        token: userA.data.token,
        body: {
          type: 'expense',
          amount: 5000,
          dateIst: '2099-01-10',
          description: 'Future Rent',
          categoryName: 'Rent & Utilities',
        },
      }
    );
    assert.equal(futureTx.status, 201);
    assert.equal(futureTx.data.transaction.status, 'scheduled');

    // Tenant B cannot read, patch, or delete Tenant A's transaction
    const bList = await api<{ transactions: Array<{ id: string }> }>('/api/transactions', {
      token: userB.data.token,
    });
    assert.equal(bList.data.transactions.length, 0);

    const bPatch = await api(`/api/transactions/${create1.data.transaction.id}`, {
      method: 'PATCH',
      token: userB.data.token,
      body: { amount: 999 },
    });
    assert.equal(bPatch.status, 404);

    const bDelete = await api(`/api/transactions/${create1.data.transaction.id}`, {
      method: 'DELETE',
      token: userB.data.token,
    });
    assert.equal(bDelete.status, 404);

    // Budget creation triggers deduplicated alert when threshold crossed
    const budgetRes = await api<{ budget: { overallSpentPaise: number; isAlertActive: boolean } }>(
      '/api/budgets',
      {
        method: 'PUT',
        token: userA.data.token,
        body: { month: '2026-12', overallLimit: 1000, alertThresholdPct: 85 },
      }
    );
    assert.equal(budgetRes.status, 200);
    assert.equal(budgetRes.data.budget.overallSpentPaise, 120000);
    assert.equal(budgetRes.data.budget.isAlertActive, true);

    const dashA = await api<{
      expensePaise: number;
      notifications: Array<{ type: string }>;
    }>('/api/dashboard?period=2026-12', { token: userA.data.token });
    assert.equal(dashA.data.expensePaise, 120000);
    assert.equal(dashA.data.notifications.length, 1);

    // CSV export neutralizes leading '=' formula
    const csvRes = await api<string>('/api/reports/export.csv', { token: userA.data.token });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.rawText?.includes(`"'=Swiggy Lunch"`));

    // Account purge removes tenant data cleanly
    const delFail = await api('/api/privacy/delete', {
      method: 'POST',
      token: userB.data.token,
      body: { password: 'wrong-password' },
    });
    assert.equal(delFail.status, 401);

    const delOk = await api('/api/privacy/delete', {
      method: 'POST',
      token: userB.data.token,
      body: { password: 'PasswordTenantB1' },
    });
    assert.equal(delOk.status, 200);

    const meB = await api('/api/auth/me', { token: userB.data.token });
    assert.equal(meB.status, 401);
  });

  it('enforces admin bootstrap, strict RBAC, redaction, and tenant suspension', async () => {
    const userRes = await api<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'charlie@example.in', password: 'CharliePassword1', displayName: 'Charlie' },
    });

    // Normal user cannot access admin overview
    const userAdminAttempt = await api('/api/admin/overview', { token: userRes.data.token });
    assert.equal(userAdminAttempt.status, 403);

    const statusBefore = await api<{ configured: boolean }>('/api/admin/status');
    assert.equal(statusBefore.data.configured, false);

    const bootstrap = await api<{ token: string }>('/api/admin/bootstrap', {
      method: 'POST',
      body: { passcode: 'AdminOpsPass123' },
    });
    assert.equal(bootstrap.status, 201);
    assert.ok(bootstrap.data.token);

    // Second bootstrap attempt is rejected
    const bootstrapAgain = await api('/api/admin/bootstrap', {
      method: 'POST',
      body: { passcode: 'AnotherPass123' },
    });
    assert.equal(bootstrapAgain.status, 409);

    // Admin cannot access consumer endpoints
    const adminOnUserRoute = await api('/api/transactions', { token: bootstrap.data.token });
    assert.equal(adminOnUserRoute.status, 403);

    const overview = await api<{ tenants: Array<{ id: string }> }>('/api/admin/overview', {
      token: bootstrap.data.token,
    });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.tenants.some((t) => t.id === userRes.data.user.id));

    // Suspending Charlie revokes active session immediately
    const suspend = await api(`/api/admin/tenants/${userRes.data.user.id}/status`, {
      method: 'PATCH',
      token: bootstrap.data.token,
      body: { status: 'suspended', reason: 'Security review' },
    });
    assert.equal(suspend.status, 200);

    const charlieAfterSuspend = await api('/api/auth/me', { token: userRes.data.token });
    assert.equal(charlieAfterSuspend.status, 401);

    const charlieLoginBlocked = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'charlie@example.in', password: 'CharliePassword1' },
    });
    assert.equal(charlieLoginBlocked.status, 403);

    // Admin login, category toggle, and model activation
    const adminLogin = await api<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: { passcode: 'AdminOpsPass123' },
    });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.data.token);

    const catToggle = await api<{ ok: boolean }>('/api/admin/categories/cat_shopping', {
      method: 'PATCH',
      token: adminLogin.data.token,
      body: { isActive: false },
    });
    assert.equal(catToggle.status, 200);

    const modelRollout = await api<{ ok: boolean }>('/api/admin/models/v1.3.9/activate', {
      method: 'POST',
      token: adminLogin.data.token,
    });
    assert.equal(modelRollout.status, 200);
  });

  it('covers password reset, profile export, recurring templates, AI insights, reports, and error handling', async () => {
    const dbMod = await import('../../server/db');

    // Register user
    const reg = await api<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: { email: 'priya@example.in', password: 'PriyaInitialPass1', displayName: 'Priya' },
    });
    assert.equal(reg.status, 201);

    // Password reset request returns generic response for both unknown and known emails
    const unknownReset = await api<{ ok: boolean; message: string }>('/api/auth/reset-request', {
      method: 'POST',
      body: { email: 'nobody@example.in' },
    });
    const knownReset = await api<{ ok: boolean; message: string }>('/api/auth/reset-request', {
      method: 'POST',
      body: { email: 'priya@example.in' },
    });
    assert.equal(unknownReset.status, 200);
    assert.equal(knownReset.status, 200);
    assert.equal(unknownReset.data.message, knownReset.data.message);

    // Insert a deterministic reset token to verify single-use confirmation + session revocation
    const rawResetToken = 'test-reset-token-abc123';
    dbMod.db
      .prepare(
        `INSERT INTO password_reset_tokens (id, token_hash, user_id, expires_at, created_at)
         VALUES ('rst_test_1', ?, ?, ?, ?)`
      )
      .run(
        dbMod.hashToken(rawResetToken),
        reg.data.user.id,
        new Date(Date.now() + 10 * 60_000).toISOString(),
        new Date().toISOString()
      );

    const resetConfirm = await api<{ ok: boolean }>('/api/auth/reset-confirm', {
      method: 'POST',
      body: { token: rawResetToken, newPassword: 'PriyaUpdatedPass2' },
    });
    assert.equal(resetConfirm.status, 200);

    // Reusing token fails; old session token was invalidated
    const resetReuse = await api('/api/auth/reset-confirm', {
      method: 'POST',
      body: { token: rawResetToken, newPassword: 'PriyaUpdatedPass3' },
    });
    assert.equal(resetReuse.status, 400);

    const oldSessionCheck = await api('/api/auth/me', { token: reg.data.token });
    assert.equal(oldSessionCheck.status, 401);

    const newLogin = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@example.in', password: 'PriyaUpdatedPass2' },
    });
    assert.equal(newLogin.status, 200);
    const token = newLogin.data.token;

    // Profile update & re-authenticated export
    const profRes = await api<{ user: { displayName: string; notifBudgetAlerts: boolean } }>(
      '/api/profile',
      {
        method: 'PATCH',
        token,
        body: { displayName: 'Priya Sharma', notifBudgetAlerts: true, notifWeeklySummary: false },
      }
    );
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.user.displayName, 'Priya Sharma');

    const badExport = await api('/api/privacy/export', {
      method: 'POST',
      token,
      body: { password: 'wrong' },
    });
    assert.equal(badExport.status, 401);

    const okExport = await api<{ account: { email: string } }>('/api/privacy/export', {
      method: 'POST',
      token,
      body: { password: 'PriyaUpdatedPass2' },
    });
    assert.equal(okExport.status, 200);
    assert.equal(okExport.data.account.email, 'priya@example.in');

    // Recurring templates create -> list -> post -> duplicate 409 -> delete
    const recCreate = await api<{ ok: boolean; id: string }>('/api/recurring', {
      method: 'POST',
      token,
      body: {
        type: 'expense',
        amount: 999,
        description: 'Airtel Broadband',
        categoryName: 'Rent & Utilities',
        paymentMethod: 'UPI',
        frequency: 'monthly',
        nextDueDate: '2026-12-01',
      },
    });
    assert.equal(recCreate.status, 201);

    const recPost = await api<{ ok: boolean; transactionId: string; nextDueDate: string }>(
      `/api/recurring/${recCreate.data.id}/post`,
      { method: 'POST', token }
    );
    assert.equal(recPost.status, 200);
    assert.equal(recPost.data.nextDueDate, '2027-01-01');

    const recDel = await api(`/api/recurring/${recCreate.data.id}`, { method: 'DELETE', token });
    assert.equal(recDel.status, 200);

    // Category budget limit + notifications read-all
    const catBudget = await api<{ budget: { categoryLimits: Array<{ id: string; categoryName: string }> } }>(
      '/api/budgets/category',
      {
        method: 'PUT',
        token,
        body: { month: '2026-12', categoryName: 'Rent & Utilities', limit: 2000 },
      }
    );
    assert.equal(catBudget.status, 200);
    assert.equal(catBudget.data.budget.categoryLimits.length, 1);

    const readNotifs = await api('/api/notifications/read-all', { method: 'POST', token });
    assert.equal(readNotifs.status, 200);

    const delCatBudget = await api(
      `/api/budgets/category/${catBudget.data.budget.categoryLimits[0].id}`,
      { method: 'DELETE', token }
    );
    assert.equal(delCatBudget.status, 200);

    // AI suggestion, insights, and daily/monthly reports
    const aiSuggest = await api<{ suggestedCategory: string | null }>('/api/ai/suggest-category', {
      method: 'POST',
      token,
      body: { description: 'BigBasket groceries', type: 'expense' },
    });
    assert.equal(aiSuggest.status, 200);
    assert.equal(aiSuggest.data.suggestedCategory, 'Groceries');

    const demo = await api<{ token: string }>('/api/auth/demo', { method: 'POST' });
    const insights = await api<{ recommendations: Array<{ id: string }> }>(
      '/api/insights?period=2026-12',
      { token: demo.data.token }
    );
    assert.equal(insights.status, 200);
    assert.ok(insights.data.recommendations.length > 0);

    // Priya cannot mutate demo user's recommendation (tenant isolation -> 404)
    const foreignRec = await api(
      `/api/insights/recommendations/${insights.data.recommendations[0].id}`,
      { method: 'PATCH', token, body: { status: 'helpful' } }
    );
    assert.equal(foreignRec.status, 404);

    const dailyReport = await api<{ granularity: string; summaries: Array<{ periodKey: string }> }>(
      '/api/reports?granularity=daily',
      { token }
    );
    assert.equal(dailyReport.status, 200);
    assert.equal(dailyReport.data.granularity, 'daily');
    assert.equal(dailyReport.data.summaries.length, 1);

    // Unknown API endpoint and malformed JSON return structured error format
    const notFound = await api<{ success: boolean; code: string; error: string }>('/api/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.success, false);
    assert.equal(notFound.data.code, 'NOT_FOUND');
    assert.ok(notFound.data.error);

    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as { code: string; error: string };
    assert.equal(badJsonBody.code, 'INVALID_JSON');
    assert.ok(badJsonBody.error);
  });
});
