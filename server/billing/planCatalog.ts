import { SubscriptionPlan } from '../types';
import { DEFAULT_PUBLIC_PLANS } from '../../shared/publicPlans';

export const DEFAULT_PLANS: SubscriptionPlan[] = DEFAULT_PUBLIC_PLANS as SubscriptionPlan[];

export function getPlanById(planId: string): SubscriptionPlan | undefined {
  return DEFAULT_PLANS.find((p) => p.id === planId);
}
