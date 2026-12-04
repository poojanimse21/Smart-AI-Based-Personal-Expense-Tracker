import type {
  PaymentMethod,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../../src/types';

export interface UserDbRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  suspension_reason: string | null;
  plan_tier: string;
  currency: string;
  timezone: string;
  is_demo: number;
  notif_budget_alerts: number;
  notif_weekly_summary: number;
  created_at: string;
}

export interface TxDbRow {
  id: string;
  user_id: string;
  type: TransactionType;
  amount_paise: number;
  date_ist: string;
  description: string;
  category_name: string;
  payment_method: PaymentMethod;
  ai_suggested_category: string | null;
  ai_confidence: number | null;
  ai_model_version: string | null;
  ai_overridden: number;
  idempotency_key: string | null;
  status: 'posted' | 'scheduled';
  created_at: string;
  updated_at: string;
}

export function assertTenantId(userId: string): string {
  if (!userId || typeof userId !== 'string') {
    throw new Error('TenantContext userId is required for tenant-scoped repository calls.');
  }
  return userId;
}

export function mapUserRow(row: UserDbRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    planTier: row.plan_tier,
    currency: row.currency,
    timezone: row.timezone,
    isDemo: row.is_demo === 1,
    notifBudgetAlerts: row.notif_budget_alerts === 1,
    notifWeeklySummary: row.notif_weekly_summary === 1,
    createdAt: row.created_at,
  };
}

export function mapTxRow(row: TxDbRow): TransactionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amountPaise: row.amount_paise,
    dateIst: row.date_ist,
    description: row.description,
    categoryName: row.category_name,
    paymentMethod: row.payment_method,
    aiSuggestedCategory: row.ai_suggested_category,
    aiConfidence: row.ai_confidence,
    aiModelVersion: row.ai_model_version,
    aiOverridden: row.ai_overridden === 1,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
