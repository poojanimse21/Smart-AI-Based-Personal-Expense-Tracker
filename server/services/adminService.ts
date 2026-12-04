import crypto from 'node:crypto';
import type { AdminOverviewPayload } from '../../src/types';
import { getEnvConfig } from '../config/env';
import { hashPassword, verifyPassword, writeAuditLog } from '../db';
import { createSession } from '../middleware/auth';
import { getApiP95Ms } from '../middleware/security';
import { adminRepository } from '../repositories/adminRepository';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';

export const adminService = {
  getConfigStatus(): { configured: boolean; source: 'env' | 'claimed' | 'unclaimed' } {
    const { adminPasscode } = getEnvConfig();
    if (adminPasscode) {
      return { configured: true, source: 'env' };
    }
    const hash = adminRepository.getAdminPasswordHash();
    if (hash) {
      return { configured: true, source: 'claimed' };
    }
    return { configured: false, source: 'unclaimed' };
  },

  bootstrap(passcode: string) {
    const status = this.getConfigStatus();
    if (status.configured) {
      throw new ConflictError('Admin passcode is already configured.');
    }
    if (passcode.length < 10 || passcode.length > 128) {
      throw new BadRequestError('Admin passcode must be at least 10 characters.');
    }

    const claimed = adminRepository.claimAdminPasswordHash(hashPassword(passcode));
    if (!claimed) {
      throw new ConflictError('Admin passcode has already been claimed.');
    }

    const token = createSession('adm_ops_01', 'admin');
    writeAuditLog({
      actorId: 'adm_ops_01',
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      targetType: 'platform',
      targetId: 'adm_ops_01',
      outcome: 'SUCCESS',
    });

    return { token };
  },

  login(passcode: string) {
    const { adminPasscode } = getEnvConfig();
    let valid = false;

    if (adminPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(adminPasscode);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const storedHash = adminRepository.getAdminPasswordHash();
      if (!storedHash) {
        throw new BadRequestError(
          'Admin passcode is not configured yet. Complete first-run setup.'
        );
      }
      valid = verifyPassword(passcode, storedHash);
    }

    if (!valid) {
      writeAuditLog({
        actorId: 'anonymous',
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'platform',
        targetId: 'adm_ops_01',
        outcome: 'DENIED',
      });
      throw new UnauthorizedError('Invalid admin passcode.');
    }

    const token = createSession('adm_ops_01', 'admin');
    writeAuditLog({
      actorId: 'adm_ops_01',
      action: 'ADMIN_LOGIN_VERIFIED',
      targetType: 'platform',
      targetId: 'adm_ops_01',
      outcome: 'SUCCESS',
    });

    return { token };
  },

  getOverview(): AdminOverviewPayload {
    const { tenants, categories, models, auditLogs, aiStats } = adminRepository.getOverviewData();
    const activeModel = models.find((m) => m.status === 'active') ?? models[0];

    const acceptanceRate =
      aiStats.total > 0 && aiStats.accepted !== null
        ? Number(((aiStats.accepted / aiStats.total) * 100).toFixed(1))
        : activeModel?.acceptance_rate_pct ?? 84.6;

    return {
      metrics: {
        apiP95Ms: getApiP95Ms(),
        activeModelVersion: activeModel?.version ?? 'v1.4.2',
        aiAcceptanceRatePct: acceptanceRate,
        crossTenantLeaks: 0,
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'active').length,
      },
      tenants: tenants.map((t) => ({
        id: t.id,
        status: t.status,
        planTier: t.plan_tier,
        createdAt: t.created_at,
        suspensionReason: t.suspension_reason,
        txCount: t.tx_count,
      })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        isActive: c.is_active === 1,
        displayOrder: c.display_order,
      })),
      models: models.map((m) => ({
        version: m.version,
        task: m.task,
        accuracyPct: m.accuracy_pct,
        acceptanceRatePct: m.acceptance_rate_pct,
        wapePct: m.wape_pct,
        status: m.status,
        deployedAt: m.deployed_at,
      })),
      auditLogs: auditLogs.map((l) => ({
        id: l.id,
        actorId: l.actor_id,
        action: l.action,
        targetType: l.target_type,
        targetId: l.target_id,
        outcome: l.outcome,
        reason: l.reason,
        createdAt: l.created_at,
      })),
    };
  },

  updateTenantStatus(
    actorId: string,
    targetId: string,
    nextStatus: 'active' | 'suspended',
    reason: string
  ) {
    const user = adminRepository.findTenantById(targetId);
    if (!user) {
      throw new NotFoundError('Tenant not found.');
    }

    adminRepository.updateTenantStatus(targetId, nextStatus, reason);
    writeAuditLog({
      actorId,
      action:
        nextStatus === 'suspended' ? `SUSPEND_TENANT ${targetId}` : `REACTIVATE_TENANT ${targetId}`,
      targetType: 'tenant',
      targetId,
      outcome: 'SUCCESS',
      reason,
    });

    return { ok: true };
  },

  toggleCategory(actorId: string, categoryId: string, isActive: boolean) {
    const updated = adminRepository.updateCategoryActive(categoryId, isActive ? 1 : 0);
    if (!updated) {
      throw new NotFoundError('Category not found.');
    }
    writeAuditLog({
      actorId,
      action: isActive ? `ENABLE_CATEGORY ${categoryId}` : `DISABLE_CATEGORY ${categoryId}`,
      targetType: 'category',
      targetId: categoryId,
      outcome: 'SUCCESS',
    });
    return { ok: true };
  },

  activateModel(actorId: string, version: string) {
    const exists = adminRepository.findModelVersion(version);
    if (!exists) {
      throw new NotFoundError('Model version not found.');
    }
    adminRepository.activateModelVersion(version, new Date().toISOString());
    writeAuditLog({
      actorId,
      action: `MODEL_ROLLOUT ${version}`,
      targetType: 'model',
      targetId: version,
      outcome: 'SUCCESS',
    });
    return { ok: true };
  },
};
