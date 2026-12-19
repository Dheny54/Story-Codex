import { FontSetting } from '../types/codex';

export interface FontOption {
  id: FontSetting;
  name: string;
  fontFamilyName: string;
  familyCss: string;
  description: string;
  previewSample: string;
  warning?: string;
  category: 'serif' | 'sans' | 'mono' | 'display';
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'serif',
    name: 'Serifada Clássica',
    fontFamilyName: 'Georgia',
    familyCss: "Georgia, 'Times New Roman', Cambria, serif",
    description: 'Tradicional, editorial e altamente confortável para leitura prolongada de crônicas.',
    previewSample: 'Era uma vez, em um universo ainda desconhecido.',
    category: 'serif'
  },
  {
    id: 'sans',
    name: 'Sem Serifa Moderna',
    fontFamilyName: 'Plus Jakarta Sans',
    familyCss: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    description: 'Aparência contemporânea, limpa e de máxima legibilidade em telas.',
    previewSample: 'Era uma vez, em um universo ainda desconhecido.',
    category: 'sans'
  },
  {
    id: 'mono',
    name: 'Monoespaçada',
    fontFamilyName: 'JetBrains Mono',
    familyCss: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    description: 'Inspirada em máquinas de escrever e ambientes técnicos de criação.',
    previewSample: 'Era uma vez, em um universo ainda desconhecido.',
    category: 'mono'
  },
  {
    id: 'cormorant',
    name: 'Literária',
    fontFamilyName: 'Cormorant Garamond',
    familyCss: "'Cormorant Garamond', Garamond, Georgia, 'Times New Roman', serif",
    description: 'Serifada nobre, expressiva e refinada com forte estética editorial literária.',
    previewSample: 'Era uma vez, em um universo ainda desconhecido.',
    category: 'serif'
  },
  {
    id: 'cinzel',
    name: 'Ornamental',
    fontFamilyName: 'Cinzel',
    familyCss: "'Cinzel', Georgia, 'Times New Roman', serif",
    description: 'Estética clássica, monumental e epigráfica para ambientações mitológicas ou épicas.',
    warning: 'Aviso: Esta fonte possui traços decorativos marcantes e caixa alta estilizada, podendo ser menos confortável para blocos longos de texto contínuo.',
    previewSample: 'Era uma vez, em um universo ainda desconhecido.',
    category: 'display'
  }
];

export function resolveFontFamily(fontSetting?: string): string {
  if (!fontSetting) return FONT_OPTIONS[0].familyCss;
  
  const normalized = fontSetting.toLowerCase().trim();
  if (normalized === 'literaria' || normalized === 'literária') {
    return FONT_OPTIONS.find((f) => f.id === 'cormorant')!.familyCss;
  }
  if (normalized === 'ornamental') {
    return FONT_OPTIONS.find((f) => f.id === 'cinzel')!.familyCss;
  }

  const found = FONT_OPTIONS.find((f) => f.id === normalized);
  return found ? found.familyCss : FONT_OPTIONS[0].familyCss;
}

export function getFontOption(fontSetting?: string): FontOption {
  if (!fontSetting) return FONT_OPTIONS[0];

  const normalized = fontSetting.toLowerCase().trim();
  if (normalized === 'literaria' || normalized === 'literária') {
    return FONT_OPTIONS.find((f) => f.id === 'cormorant')!;
  }
  if (normalized === 'ornamental') {
    return FONT_OPTIONS.find((f) => f.id === 'cinzel')!;
  }

  return FONT_OPTIONS.find((f) => f.id === normalized) || FONT_OPTIONS[0];
}
