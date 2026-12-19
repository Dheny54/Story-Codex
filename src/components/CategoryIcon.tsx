import React from 'react';
import {
  Users,
  User,
  Crown,
  Fingerprint,
  Smile,
  Heart,
  Skull,
  Ghost,
  Eye,
  MapPin,
  Globe,
  Compass,
  Landmark,
  Castle,
  Home,
  Mountain,
  Trees,
  Anchor,
  Shield,
  Swords,
  Sparkles,
  Flame,
  Zap,
  Wand2,
  Target,
  Crosshair,
  Award,
  Package,
  Box,
  Key,
  Scroll,
  Gem,
  BookOpen,
  Feather,
  Cpu,
  Coins,
  Calendar,
  Clock,
  Hourglass,
  Sun,
  Moon,
  Star,
  Languages,
  BookMarked,
  Bookmark,
  Tag,
  Flag,
  HelpCircle,
  LucideProps
} from 'lucide-react';
import { CategoryDefinition } from '../types/codex';

interface CategoryIconProps {
  category?: CategoryDefinition | { iconName?: string; customIconUrl?: string; id?: string; name?: string } | string;
  iconName?: string;
  customIconUrl?: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

const iconMap: Record<string, React.FC<LucideProps>> = {
  Users,
  User,
  Crown,
  Fingerprint,
  Smile,
  Heart,
  Skull,
  Ghost,
  Eye,
  MapPin,
  Globe,
  Compass,
  Landmark,
  Castle,
  Home,
  Mountain,
  Trees,
  Anchor,
  Shield,
  Swords,
  Sparkles,
  Flame,
  Zap,
  Wand2,
  Target,
  Crosshair,
  Award,
  Package,
  Box,
  Key,
  Scroll,
  Gem,
  BookOpen,
  Feather,
  Cpu,
  Coins,
  Calendar,
  Clock,
  Hourglass,
  Sun,
  Moon,
  Star,
  Languages,
  BookMarked,
  Bookmark,
  Tag,
  Flag
};

// Fallback icon name by category slug
const defaultCategoryIcons: Record<string, string> = {
  personagem: 'Users',
  lugar: 'MapPin',
  pais: 'Globe',
  regiao: 'Compass',
  especie: 'Fingerprint',
  religiao: 'Sun',
  organizacao: 'Shield',
  objeto: 'Package',
  evento: 'Calendar',
  magia: 'Sparkles',
  conceito: 'BookMarked',
  criatura: 'Skull',
  tecnologia: 'Zap',
  idioma: 'Languages',
  cultura: 'Crown'
};

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  category,
  iconName,
  customIconUrl,
  size = 16,
  className = '',
  style
}) => {
  // Determine if there is an imported custom icon URL
  const resolvedCustomUrl =
    customIconUrl || (typeof category === 'object' && category ? category.customIconUrl : undefined);

  if (resolvedCustomUrl) {
    return (
      <img
        src={resolvedCustomUrl}
        alt={typeof category === 'object' && category ? category.name || 'Ícone' : 'Ícone'}
        style={{ width: size, height: size, ...style }}
        className={`object-contain inline-block shrink-0 rounded-xs ${className}`}
      />
    );
  }

  // Determine icon name
  const resolvedIconName =
    iconName ||
    (typeof category === 'object' && category ? category.iconName : undefined) ||
    (typeof category === 'string' ? defaultCategoryIcons[category] || 'Bookmark' : undefined) ||
    'Bookmark';

  const IconComponent = iconMap[resolvedIconName] || HelpCircle;

  return <IconComponent size={size} className={className} style={style} />;
};
