import { CategoryDefinition } from '../types/codex';

export const DEFAULT_CATEGORIES: CategoryDefinition[] = [
  {
    id: 'personagem',
    name: 'Personagens',
    singularName: 'Personagem',
    description: 'Protagonistas, antagonistas, mentores e figuras históricas do universo.',
    iconName: 'Users',
    color: '#3b82f6',
    isDefault: true,
    order: 1
  },
  {
    id: 'lugar',
    name: 'Lugares & Cidades',
    singularName: 'Lugar',
    description: 'Cidades, fortalezas, santuários, ruínas e pontos de interesse geográfico.',
    iconName: 'MapPin',
    color: '#10b981',
    isDefault: true,
    order: 2
  },
  {
    id: 'pais',
    name: 'Países & Nações',
    singularName: 'País',
    description: 'Reinos, impérios, repúblicas, federações e soberanias políticas.',
    iconName: 'Globe',
    color: '#06b6d4',
    isDefault: true,
    order: 3
  },
  {
    id: 'regiao',
    name: 'Regiões & Territórios',
    singularName: 'Região',
    description: 'Continentes, vales, florestas ancestrais, mares e zonas fronteiriças.',
    iconName: 'Compass',
    color: '#14b8a6',
    isDefault: true,
    order: 4
  },
  {
    id: 'especie',
    name: 'Espécies & Etnias',
    singularName: 'Espécie',
    description: 'Humanos, elfos, híbridos, linhagens biológicas ou cósmicas.',
    iconName: 'Fingerprint',
    color: '#8b5cf6',
    isDefault: true,
    order: 5
  },
  {
    id: 'religiao',
    name: 'Religiões & Crenças',
    singularName: 'Religião',
    description: 'Panteões, seitas, ordens eclesiásticas, dogmas e mitologias.',
    iconName: 'Sun',
    color: '#f59e0b',
    isDefault: true,
    order: 6
  },
  {
    id: 'organizacao',
    name: 'Organizações & Facções',
    singularName: 'Organização',
    description: 'Guildas, agências secretas, partidos, rebeldes, conselhos e empresas.',
    iconName: 'Shield',
    color: '#ef4444',
    isDefault: true,
    order: 7
  },
  {
    id: 'objeto',
    name: 'Artefatos & Objetos',
    singularName: 'Objeto',
    description: 'Relíquias, armas forjadas, itens mágicos, tomos e maquinarias.',
    iconName: 'Package',
    color: '#ec4899',
    isDefault: true,
    order: 8
  },
  {
    id: 'evento',
    name: 'Eventos Históricos',
    singularName: 'Evento',
    description: 'Batalhas, tratados, cataclismas, descobertas e coroações.',
    iconName: 'Calendar',
    color: '#f97316',
    isDefault: true,
    order: 9
  },
  {
    id: 'magia',
    name: 'Sistemas de Magia',
    singularName: 'Sistema de Magia',
    description: 'Leis arcanas, feitiços, fontes de mana, rituais e disciplinas sobrenaturais.',
    iconName: 'Sparkles',
    color: '#a855f7',
    isDefault: true,
    order: 10
  },
  {
    id: 'conceito',
    name: 'Conceitos & Leis',
    singularName: 'Conceito',
    description: 'Filosofias, profecias, leis cosmológicas, física do mundo e ordens morais.',
    iconName: 'BookMarked',
    color: '#64748b',
    isDefault: true,
    order: 11
  },
  {
    id: 'criatura',
    name: 'Criaturas & Monstros',
    singularName: 'Criatura',
    description: 'Feras místicas, leviatãs, quimeras, dragões e fauna fantástica.',
    iconName: 'Skull',
    color: '#84cc16',
    isDefault: true,
    order: 12
  },
  {
    id: 'tecnologia',
    name: 'Tecnologia & Ciência',
    singularName: 'Tecnologia',
    description: 'Engenhocas, naves, cibernética, alquimia mecânica e invenções.',
    iconName: 'Zap',
    color: '#0284c7',
    isDefault: true,
    order: 13
  }
];

export interface IconCatalogItem {
  name: string;
  label: string;
  category: string;
}

export const ICON_CATALOG: IconCatalogItem[] = [
  // Seres & Pessoas
  { name: 'Users', label: 'Personagens / Pessoas', category: 'Pessoas' },
  { name: 'User', label: 'Indivíduo / Herói', category: 'Pessoas' },
  { name: 'Crown', label: 'Realeza / Líder', category: 'Pessoas' },
  { name: 'Fingerprint', label: 'Identidade / Linhagem', category: 'Pessoas' },
  { name: 'Smile', label: 'Aliado / Amigo', category: 'Pessoas' },
  { name: 'Heart', label: 'Amor / Emoção', category: 'Pessoas' },
  { name: 'Skull', label: 'Morte / Monstro', category: 'Pessoas' },
  { name: 'Ghost', label: 'Espírito / Alma', category: 'Pessoas' },
  { name: 'Eye', label: 'Observador / Olhar', category: 'Pessoas' },

  // Lugares & Geografia
  { name: 'MapPin', label: 'Local / Cidade', category: 'Lugares' },
  { name: 'Globe', label: 'Mundo / Planeta', category: 'Lugares' },
  { name: 'Compass', label: 'Exploração / Região', category: 'Lugares' },
  { name: 'Landmark', label: 'Monumento / Governo', category: 'Lugares' },
  { name: 'Castle', label: 'Castelo / Fortaleza', category: 'Lugares' },
  { name: 'Home', label: 'Lar / Assentamento', category: 'Lugares' },
  { name: 'Mountain', label: 'Montanha / Pico', category: 'Lugares' },
  { name: 'Trees', label: 'Floresta / Bosque', category: 'Lugares' },
  { name: 'Anchor', label: 'Porto / Mar', category: 'Lugares' },

  // Combate & Poder
  { name: 'Shield', label: 'Escudo / Defesa', category: 'Combate' },
  { name: 'Swords', label: 'Espadas / Duelo', category: 'Combate' },
  { name: 'Sparkles', label: 'Magia / Brilho', category: 'Combate' },
  { name: 'Flame', label: 'Fogo / Paixão', category: 'Combate' },
  { name: 'Zap', label: 'Raio / Energia', category: 'Combate' },
  { name: 'Wand2', label: 'Varinha / Conjurador', category: 'Combate' },
  { name: 'Target', label: 'Alvo / Precisão', category: 'Combate' },
  { name: 'Crosshair', label: 'Mira / Foco', category: 'Combate' },
  { name: 'Award', label: 'Medalha / Honra', category: 'Combate' },

  // Itens & Conhecimento
  { name: 'Package', label: 'Item / Baú', category: 'Itens' },
  { name: 'Box', label: 'Caixa / Caixa-forte', category: 'Itens' },
  { name: 'Key', label: 'Chave / Mistério', category: 'Itens' },
  { name: 'Scroll', label: 'Pergaminho / Manuscrito', category: 'Itens' },
  { name: 'Gem', label: 'Joia / Cristal', category: 'Itens' },
  { name: 'BookOpen', label: 'Livro Aberto / Estudo', category: 'Itens' },
  { name: 'Feather', label: 'Pena / Escrita', category: 'Itens' },
  { name: 'Cpu', label: 'Circuito / Computação', category: 'Itens' },
  { name: 'Coins', label: 'Moedas / Economia', category: 'Itens' },

  // Tempo & Misticismo
  { name: 'Calendar', label: 'Calendário / Data', category: 'Tempo' },
  { name: 'Clock', label: 'Relógio / Hora', category: 'Tempo' },
  { name: 'Hourglass', label: 'Ampulheta / Época', category: 'Tempo' },
  { name: 'Sun', label: 'Sol / Divino', category: 'Tempo' },
  { name: 'Moon', label: 'Lua / Noturno', category: 'Tempo' },
  { name: 'Star', label: 'Estrela / Destino', category: 'Tempo' },
  { name: 'Languages', label: 'Idioma / Dialeto', category: 'Conceitos' },
  { name: 'BookMarked', label: 'Marcador / Filosofia', category: 'Conceitos' },
  { name: 'Bookmark', label: 'Favorito / Categoria', category: 'Conceitos' },
  { name: 'Tag', label: 'Etiqueta / Tag', category: 'Conceitos' },
  { name: 'Flag', label: 'Bandeira / Facção', category: 'Conceitos' }
];

export const CATEGORY_PALETTE = [
  { name: 'Azul Real', hex: '#3b82f6' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Ciano', hex: '#06b6d4' },
  { name: 'Teal', hex: '#14b8a6' },
  { name: 'Roxo', hex: '#8b5cf6' },
  { name: 'Violeta', hex: '#a855f7' },
  { name: 'Âmbar', hex: '#f59e0b' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Vermelho', hex: '#ef4444' },
  { name: 'Rosa', hex: '#ec4899' },
  { name: 'Limão', hex: '#84cc16' },
  { name: 'Ardósia', hex: '#64748b' }
];
