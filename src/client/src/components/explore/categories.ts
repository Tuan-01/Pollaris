import {
  Clapperboard,
  Coffee,
  Laptop,
  MessageCircle,
  Plane,
  Trophy,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { POLL_CATEGORIES, type PollCategory } from '@/types/poll';

export const CATEGORY_ICONS: Record<PollCategory, LucideIcon> = {
  TECHNOLOGY: Laptop,
  TRAVEL: Plane,
  FOOD: UtensilsCrossed,
  ENTERTAINMENT: Clapperboard,
  SPORTS: Trophy,
  LIFESTYLE: Coffee,
  COMMUNITY: Users,
  GENERAL: MessageCircle,
};

export const categoryLabel = (category: PollCategory) =>
  POLL_CATEGORIES.find(({ value }) => value === category)?.label ?? category;
