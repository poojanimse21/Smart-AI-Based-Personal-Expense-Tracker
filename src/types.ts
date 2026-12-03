export type ScreenKey =
  | 'dashboard'
  | 'transactions'
  | 'budgets'
  | 'ai-insights'
  | 'reports'
  | 'profile'
  | 'auth'
  | 'admin';

export type TransactionType = 'expense' | 'income';

export type PaymentMethod =
  | 'UPI'
  | 'Debit Card'
  | 'Credit Card'
  | 'NEFT'
  | 'IMPS'
  | 'Cash';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  planTier: string;
  currency: string;
  timezone: string;
  isDemo: boolean;
  notifBudgetAlerts: boolean;
  notifWeeklySummary: boolean;
  createdAt: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  type: TransactionType;
  isActive: boolean;
  displayOrder: number;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type: TransactionType;
  amountPaise: number;
  dateIst: string; // YYYY-MM-DD
  description: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  aiSuggestedCategory: string | null;
  aiConfidence: number | null;
  aiModelVersion: string | null;
  aiOverridden: boolean;
  status: 'posted' | 'scheduled';
  createdAt: string;
  updatedAt: string;
}

export interface RecurringTemplate {
  id: string;
  type: TransactionType;
  amountPaise: number;
  description: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  frequency: 'monthly' | 'weekly';
  nextDueDate: string;
  lastPostedDate: string | null;
  isActive: boolean;
}

export interface CategoryBreakdownItem {
  categoryName: string;
  amountPaise: number;
  percentage: number;
}

export interface MonthlyCashFlowItem {
  month: string; // YYYY-MM
  label: string; // e.g. Jul
  incomePaise: number;
  expensePaise: number;
  netPaise: number;
  savingsRate: number;
}

export interface BudgetCategoryLimit {
  id: string;
  categoryName: string;
  limitPaise: number;
  spentPaise: number;
  utilizationPct: number;
  status: 'within' | 'warning' | 'over';
}

export interface BudgetSummary {
  month: string;
  overallLimitPaise: number;
  overallSpentPaise: number;
  utilizationPct: number;
  alertThresholdPct: number;
  isAlertActive: boolean;
  categoryLimits: BudgetCategoryLimit[];
}

export interface CategoryForecastItem {
  categoryName: string;
  pointEstimatePaise: number;
  lowerBoundPaise: number;
  upperBoundPaise: number;
}

export interface ForecastResult {
  month: string;
  eligible: boolean;
  reason: string;
  monthsAvailable: number;
  monthsRequired: number;
  transactionsCount: number;
  transactionsRequired: number;
  modelVersion: string;
  generatedAt: string;
  pointEstimatePaise: number | null;
  lowerBoundPaise: number | null;
  upperBoundPaise: number | null;
  overrunRiskLabel: 'Low' | 'Moderate' | 'High' | null;
  overrunRiskPct: number | null;
  budgetLimitPaise: number | null;
  categoryBreakdown: CategoryForecastItem[];
}

export interface RecommendationItem {
  id: string;
  period: string;
  type: 'saving_tip' | 'anomaly';
  title: string;
  subtitle: string;
  explanation: string;
  confidencePct: number;
  status: 'active' | 'helpful' | 'irrelevant' | 'dismissed';
  modelVersion: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardPayload {
  period: string;
  availablePeriods: string[];
  incomePaise: number;
  expensePaise: number;
  balancePaise: number;
  savingsRatePct: number;
  expenseDeltaPct: number | null;
  prevPeriodLabel: string | null;
  categoryBreakdown: CategoryBreakdownItem[];
  sixMonthTrend: MonthlyCashFlowItem[];
  recentTransactions: TransactionRecord[];
  budget: BudgetSummary;
  forecast: ForecastResult;
  recommendations: RecommendationItem[];
  notifications: NotificationItem[];
}

export interface AISuggestionResult {
  suggestedCategory: string | null;
  confidence: number;
  label: string;
  isLowConfidence: boolean;
  method: string;
  modelVersion: string;
}

export interface AdminTenantRow {
  id: string;
  status: 'active' | 'suspended';
  planTier: string;
  createdAt: string;
  suspensionReason: string | null;
  txCount: number;
}

export interface ModelVersionRow {
  version: string;
  task: string;
  accuracyPct: number;
  acceptanceRatePct: number;
  wapePct: number;
  status: 'active' | 'archived' | 'rolled_back';
  deployedAt: string;
}

export interface AuditLogRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  outcome: string;
  reason: string | null;
  createdAt: string;
}

export interface AdminOverviewPayload {
  metrics: {
    apiP95Ms: number;
    activeModelVersion: string;
    aiAcceptanceRatePct: number;
    crossTenantLeaks: number;
    totalTenants: number;
    activeTenants: number;
  };
  tenants: AdminTenantRow[];
  categories: CategoryItem[];
  models: ModelVersionRow[];
  auditLogs: AuditLogRow[];
}
