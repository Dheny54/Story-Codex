export interface RelationTypeItem {
  id: string;
  label: string;
  desc: string;
}

export interface RelationCategoryGroup {
  name: string;
  icon: string;
  color: string;
  types: RelationTypeItem[];
}

export const PRESET_RELATION_CATEGORIES: RelationCategoryGroup[] = [
  {
    name: 'Amizade & Afeto',
    icon: '🤝',
    color: '#10b981',
    types: [
      { id: 'amizade', label: 'Amizade', desc: 'Relação de carinho, apoio mútuo e companheirismo' },
      { id: 'melhores amigos', label: 'Melhores Amigos', desc: 'Laço fraternal íntimo e incondicional' },
      { id: 'companheiros', label: 'Companheiros de Jornada', desc: 'Viajam, lutam ou enfrentam desafios lado a lado' },
      { id: 'confiança mútua', label: 'Confiança Mútua', desc: 'Acreditam plenamente na integridade um do outro' },
      { id: 'irmandade', label: 'Irmandade de Armas', desc: 'Vínculo forjado em batalhas ou causas em comum' },
    ]
  },
  {
    name: 'Rivalidade, Inimizade & Conflito',
    icon: '⚔️',
    color: '#ef4444',
    types: [
      { id: 'inimizade', label: 'Inimizade', desc: 'Hostilidade declarada ou animosidade mútua' },
      { id: 'rivalidade', label: 'Rivalidade', desc: 'Competição constante pelo mesmo objetivo ou status' },
      { id: 'conflito', label: 'Conflito Aberto', desc: 'Disputa ativa ou confronto direto' },
      { id: 'rancor', label: 'Rancor / Vingança', desc: 'Mágoa profunda e desejo ativo de retaliação' },
      { id: 'ódio mortal', label: 'Ódio Mortal', desc: 'Incompatibilidade visceral e destrutiva' },
      { id: 'desconfiança', label: 'Desconfiança / Tensão', desc: 'Suspeita mútua e vigilância velada' },
      { id: 'antagonismo', label: 'Antagonismo Ideológico', desc: 'Convicções ou princípios irreconciliáveis' },
    ]
  },
  {
    name: 'Romance & Sentimentos',
    icon: '❤️',
    color: '#ec4899',
    types: [
      { id: 'romance', label: 'Romance', desc: 'Relacionamento romântico e afetivo' },
      { id: 'casamento', label: 'Casamento / Noivado', desc: 'União formal ou matrimonial' },
      { id: 'paixão secreta', label: 'Paixão Secreta', desc: 'Sentimento amoroso oculto não revelado' },
      { id: 'interesse amoroso', label: 'Interesse Amoroso', desc: 'Atração recíproca ou paquera' },
      { id: 'amor proibido', label: 'Amor Proibido', desc: 'Impedido por leis, facções, crenças ou destino' },
      { id: 'ex-parceiros', label: 'Ex-Parceiros', desc: 'Relacionamento amoroso terminado no passado' },
    ]
  },
  {
    name: 'Família & Parentesco',
    icon: '👑',
    color: '#f59e0b',
    types: [
      { id: 'família', label: 'Família / Parentesco', desc: 'Membros da mesma família consanguínea' },
      { id: 'pais e filhos', label: 'Pais / Filhos', desc: 'Filiação e linhagem parental direta' },
      { id: 'irmãos', label: 'Irmãos / Irmãs', desc: 'Laço fraternal de sangue' },
      { id: 'ancestral', label: 'Ancestral / Descendente', desc: 'Herança geracional e histórico dinástico' },
      { id: 'mesmo clã', label: 'Mesmo Clã / Linhagem', desc: 'Pertencem à mesma casa nobre ou tribo' },
      { id: 'adotivo', label: 'Laço Adotivo', desc: 'Acolhimento familiar legal ou afetivo sem laço de sangue' },
    ]
  },
  {
    name: 'Hierarquia, Aliança & Profissional',
    icon: '🛡️',
    color: '#3b82f6',
    types: [
      { id: 'aliança', label: 'Aliança Estratégica', desc: 'Pacto político, militar ou de interesses em comum' },
      { id: 'mestre e discípulo', label: 'Mestre / Discípulo', desc: 'Transmissão direta de saberes e treinamento' },
      { id: 'mentor', label: 'Mentor / Tutor', desc: 'Guia moral, acadêmico ou espiritual' },
      { id: 'líder e subordinado', label: 'Líder / Subordinado', desc: 'Comando e hierarquia militar ou organizacional' },
      { id: 'lealdade', label: 'Juramento de Lealdade', desc: 'Vassalagem ou compromisso incondicional' },
      { id: 'colegas', label: 'Colegas de Ofício', desc: 'Trabalham juntos na mesma guilda, ordem ou corte' },
      { id: 'patrono', label: 'Patrono e Protegido', desc: 'Financiamento ou respaldo institucional' },
      { id: 'empregador', label: 'Empregador e Empregado', desc: 'Relação contratual ou de serviço' },
    ]
  },
  {
    name: 'Místico, Sobrenatural & Oculto',
    icon: '🔮',
    color: '#8b5cf6',
    types: [
      { id: 'pacto', label: 'Pacto / Contrato Mágico', desc: 'Acordo sobrenatural com cláusulas místicas' },
      { id: 'pacto de sangue', label: 'Pacto de Sangue', desc: 'Vínculo irrevogável selado com essência vital' },
      { id: 'vínculo de alma', label: 'Vínculo de Alma', desc: 'Conexão psíquica, empática ou espiritual profunda' },
      { id: 'maldição', label: 'Maldição Compartilhada', desc: 'Amarrados pelo mesmo fardo, feitiço ou destino' },
      { id: 'criador e criação', label: 'Criador e Criação', desc: 'Golem, criatura mágica, constructo ou IA' },
      { id: 'servidão mágica', label: 'Servidão Mágica / Familiar', desc: 'Entidade invocada, espírito ou vassalo mágico' },
      { id: 'conspiração', label: 'Conspiração Secreta', desc: 'Acordo clandestino nos bastidores do poder' },
    ]
  },
  {
    name: 'Dinâmicas Narrativas & Dramáticas',
    icon: '📜',
    color: '#06b6d4',
    types: [
      { id: 'dívida de vida', label: 'Dívida de Vida', desc: 'Um deve sua sobrevivência ou salvação ao outro' },
      { id: 'traição', label: 'Traição / Traidor', desc: 'Quebra dolorosa de confiança no passado' },
      { id: 'chantagem', label: 'Chantagem / Manipulação', desc: 'Coerção através de segredos, medo ou poder' },
      { id: 'salvador', label: 'Salvador e Resgatado', desc: 'História de resgate determinante para a trama' },
      { id: 'proteção', label: 'Protetor e Protegido', desc: 'Guardião devotado à integridade do outro' },
      { id: 'antigo aliado', label: 'Antigo Aliado (Afastados)', desc: 'Foram muito próximos, mas hoje seguem caminhos separados' },
    ]
  }
];

// Quick shortcut pills for 1-click selection
export const QUICK_RELATION_SHORTCUTS = [
  { id: 'amizade', label: 'Amizade', icon: '🤝', color: '#10b981' },
  { id: 'inimizade', label: 'Inimizade', icon: '⚔️', color: '#ef4444' },
  { id: 'conflito', label: 'Conflito', icon: '⚡', color: '#f97316' },
  { id: 'aliança', label: 'Aliança', icon: '🛡️', color: '#3b82f6' },
  { id: 'romance', label: 'Romance', icon: '❤️', color: '#ec4899' },
  { id: 'família', label: 'Família', icon: '👑', color: '#f59e0b' },
  { id: 'rivalidade', label: 'Rivalidade', icon: '🎯', color: '#e11d48' },
  { id: 'mestre e discípulo', label: 'Mestre / Discípulo', icon: '🧙', color: '#6366f1' },
  { id: 'pacto', label: 'Pacto', icon: '🔮', color: '#8b5cf6' },
  { id: 'dívida de vida', label: 'Dívida de Vida', icon: '📜', color: '#06b6d4' },
];

/**
 * Returns a fitting color based on relation type string
 */
export function getRelationCategoryColor(type: string): string {
  const t = (type || '').toLowerCase().trim();

  // Conflicts & Enmities
  if (
    t.includes('inimig') ||
    t.includes('rival') ||
    t.includes('conflito') ||
    t.includes('ódio') ||
    t.includes('odio') ||
    t.includes('rancor') ||
    t.includes('antagon') ||
    t.includes('desconfian')
  ) {
    return '#ef4444'; // Red
  }

  // Romance
  if (
    t.includes('romance') ||
    t.includes('casamento') ||
    t.includes('amor') ||
    t.includes('paix') ||
    t.includes('amante')
  ) {
    return '#ec4899'; // Pink
  }

  // Friendship & Affection
  if (
    t.includes('amizade') ||
    t.includes('amigo') ||
    t.includes('companheir') ||
    t.includes('irmandade') ||
    t.includes('confian')
  ) {
    return '#10b981'; // Emerald
  }

  // Family
  if (
    t.includes('família') ||
    t.includes('familia') ||
    t.includes('pai') ||
    t.includes('mãe') ||
    t.includes('mae') ||
    t.includes('filho') ||
    t.includes('irm') ||
    t.includes('ancestral') ||
    t.includes('clã') ||
    t.includes('cla') ||
    t.includes('adotiv')
  ) {
    return '#f59e0b'; // Amber
  }

  // Hierarchy & Alliances
  if (
    t.includes('alian') ||
    t.includes('mestre') ||
    t.includes('mentor') ||
    t.includes('discíp') ||
    t.includes('discip') ||
    t.includes('líder') ||
    t.includes('lider') ||
    t.includes('lealdade') ||
    t.includes('colega') ||
    t.includes('patrono') ||
    t.includes('empregad')
  ) {
    return '#3b82f6'; // Blue
  }

  // Mystical & Pacts
  if (
    t.includes('pacto') ||
    t.includes('alma') ||
    t.includes('mágic') ||
    t.includes('magic') ||
    t.includes('maldi') ||
    t.includes('cria') ||
    t.includes('servid') ||
    t.includes('conspir') ||
    t.includes('místic') ||
    t.includes('mistic')
  ) {
    return '#8b5cf6'; // Violet
  }

  // Narrative dynamic & debt
  if (
    t.includes('dívida') ||
    t.includes('divida') ||
    t.includes('trai') ||
    t.includes('chanta') ||
    t.includes('salva') ||
    t.includes('prote')
  ) {
    return '#06b6d4'; // Cyan
  }

  return '#94a3b8'; // Slate default
}

/**
 * Finds information about a relation type (label, icon, category, description)
 */
export function getRelationTypeInfo(type: string): {
  label: string;
  icon: string;
  color: string;
  desc?: string;
  categoryName?: string;
} {
  const normalized = (type || '').toLowerCase().trim();

  for (const group of PRESET_RELATION_CATEGORIES) {
    for (const item of group.types) {
      if (item.id === normalized || item.label.toLowerCase() === normalized) {
        return {
          label: item.label,
          icon: group.icon,
          color: group.color,
          desc: item.desc,
          categoryName: group.name,
        };
      }
    }
  }

  const color = getRelationCategoryColor(type);
  return {
    label: type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Personalizado',
    icon: '🔗',
    color,
    desc: 'Tipo de relação customizado',
  };
}
