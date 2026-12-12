import {
  Briefcase,
  Car,
  Coffee,
  Dumbbell,
  Ellipsis,
  Film,
  Heart,
  House,
  Plane,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Utensils,
  Zap,
} from "lucide-react";
import type { ComponentType } from "react";
import { categoryIconKey, type IconKey } from "../lib/categoryIcon.ts";

const ICONS: Record<IconKey, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  home: House,
  utensils: Utensils,
  bag: ShoppingBag,
  cart: ShoppingCart,
  zap: Zap,
  car: Car,
  coffee: Coffee,
  heart: Heart,
  plane: Plane,
  film: Film,
  dumbbell: Dumbbell,
  briefcase: Briefcase,
  other: Ellipsis,
  tag: Tag,
};

export const CategoryIcon = ({
  name,
  group,
  size = 16,
}: {
  name: string;
  group: string;
  size?: number;
}) => {
  const Icon = ICONS[categoryIconKey(name, group)];
  return <Icon size={size} strokeWidth={1.75} />;
};
