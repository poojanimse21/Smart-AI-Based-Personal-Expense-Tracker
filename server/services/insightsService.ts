import type { TransactionType } from '../../src/types';
import { computeMonthlyForecast, suggestCategoryLocal, syncRecommendations } from '../aiEngine';
import { notificationRepository, recommendationRepository } from '../repositories/budgetRepository';
import { NotFoundError } from '../utils/errors';

export const insightsService = {
  suggestCategory(userId: string, description: string, type: TransactionType) {
    return suggestCategoryLocal(userId, description, type);
  },

  getInsights(userId: string, period: string) {
    const forecast = computeMonthlyForecast(userId, period);
    const recommendations = syncRecommendations(userId, period);
    return { forecast, recommendations };
  },

  updateRecommendationFeedback(
    userId: string,
    id: string,
    status: 'helpful' | 'irrelevant' | 'dismissed'
  ) {
    const updated = recommendationRepository.updateStatus(userId, id, status);
    if (!updated) {
      throw new NotFoundError('Recommendation not found.');
    }
    return { ok: true, status };
  },

  markAllNotificationsRead(userId: string) {
    notificationRepository.markAllRead(userId);
    return { ok: true };
  },
};
