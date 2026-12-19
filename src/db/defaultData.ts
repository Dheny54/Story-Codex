import {
  EntityTemplate,
  Project,
  Entity,
  Relation,
  TimelineEvent,
  StoryBeat,
  StoryScene,
  StorySpine,
  ForeshadowingClue,
  QuickNote,
  CharacterArc,
  StoryConflict,
  CharacterMotivation
} from '../types/codex';

export const DEFAULT_TEMPLATES: EntityTemplate[] = [
  {
    id: 'template_personagem',
    name: 'Personagem',
    category: 'personagem',
    icon: 'User',
    description: 'Ficha biográfica, psicológica, visual e narrativa completa para protagonistas, antagonistas e secundários.',
    defaultSections: [
      {
        id: 'sec_identificacao',
        title: 'Identificação Geral',
        order: 1,
        fields: [
          { id: 'f_nome_completo', label: 'Nome Completo', type: 'text', value: '', icon: 'User', order: 1, visible: true },
          { id: 'f_apelidos', label: 'Apelidos / Título', type: 'text', value: '', icon: 'Award', order: 2, visible: true },
          { id: 'f_sexo', label: 'Sexo / Gênero', type: 'text', value: '', icon: 'Smile', order: 3, visible: true },
          { id: 'f_idade', label: 'Idade', type: 'number', value: '', icon: 'Calendar', order: 4, visible: true },
          { id: 'f_nascimento', label: 'Data de Nascimento', type: 'text', value: '', icon: 'Cake', order: 5, visible: true, placeholder: 'Ex: 14/05/1984 ou Ano 412 da Terceira Era' },
          { id: 'f_local_nascimento', label: 'Local de Nascimento', type: 'text', value: '', icon: 'MapPin', order: 6, visible: true },
          { id: 'f_pais', label: 'País / Pátria', type: 'reference', value: '', referenceTargetType: 'pais', icon: 'Globe', order: 7, visible: true },
          { id: 'f_ocupacao', label: 'Ocupação / Ofício', type: 'text', value: '', icon: 'Briefcase', order: 8, visible: true },
          { id: 'f_estado_civil', label: 'Estado Civil', type: 'text', value: '', icon: 'Heart', order: 9, visible: true },
          { id: 'f_status_vida', label: 'Status de Vida', type: 'select', value: 'Vivo', options: ['Vivo', 'Falecido', 'Desaparecido', 'Imortal', 'Incerto'], icon: 'Activity', order: 10, visible: true },
          { id: 'f_especie', label: 'Espécie / Linhagem', type: 'reference', value: '', referenceTargetType: 'especie', icon: 'Fingerprint', order: 11, visible: true }
        ]
      },
      {
        id: 'sec_aparencia',
        title: 'Aparência & Presença',
        order: 2,
        fields: [
          { id: 'f_cabelo', label: 'Cabelo', type: 'text', value: '', icon: 'Sparkles', order: 1, visible: true },
          { id: 'f_olhos', label: 'Olhos', type: 'text', value: '', icon: 'Eye', order: 2, visible: true },
          { id: 'f_pele', label: 'Pele / Tez', type: 'text', value: '', icon: 'Sun', order: 3, visible: true },
          { id: 'f_altura_peso', label: 'Altura & Porte', type: 'text', value: '', icon: 'Ruler', order: 4, visible: true },
          { id: 'f_voz', label: 'Voz & Cadência', type: 'text', value: '', icon: 'Mic', order: 5, visible: true },
          { id: 'f_estilo', label: 'Estilo & Roupas habituais', type: 'textarea', value: '', icon: 'Shirt', order: 6, visible: true },
          { id: 'f_marcas', label: 'Marcas, Cicatrizes & Tatuagens', type: 'textarea', value: '', icon: 'Zap', order: 7, visible: true },
          { id: 'f_acessorios', label: 'Itens Marcantes / Acessórios', type: 'text', value: '', icon: 'Shield', order: 8, visible: true }
        ]
      },
      {
        id: 'sec_personalidade',
        title: 'Personalidade & Psicologia',
        order: 3,
        fields: [
          { id: 'f_temperamento', label: 'Temperamento Geral', type: 'text', value: '', icon: 'Compass', order: 1, visible: true },
          { id: 'f_qualidades', label: 'Principais Virtudes', type: 'textarea', value: '', icon: 'CheckCircle', order: 2, visible: true },
          { id: 'f_defeitos', label: 'Defeitos & Fraquezas', type: 'textarea', value: '', icon: 'AlertTriangle', order: 3, visible: true },
          { id: 'f_medos', label: 'Maior Medo / Pavor', type: 'textarea', value: '', icon: 'Skull', order: 4, visible: true },
          { id: 'f_valores', label: 'Crenças & Princípios morais', type: 'textarea', value: '', icon: 'BookOpen', order: 5, visible: true },
          { id: 'f_maneirismos', label: 'Hábitos & Maneirismos', type: 'textarea', value: '', icon: 'Coffee', order: 6, visible: true }
        ]
      },
      {
        id: 'sec_historia',
        title: 'História & Passado',
        order: 4,
        fields: [
          { id: 'f_origem', label: 'Infância & Raízes Familiares', type: 'textarea', value: '', icon: 'Home', order: 1, visible: true },
          { id: 'f_marcos', label: 'Eventos Cruciais do Passado', type: 'textarea', value: '', icon: 'Clock', order: 2, visible: true },
          { id: 'f_trauma', label: 'Ferida Fantasma / Trauma Central', type: 'textarea', value: '', icon: 'Anchor', order: 3, visible: true },
          { id: 'f_situacao_atual', label: 'Situação Atual na Narrativa', type: 'textarea', value: '', icon: 'Flag', order: 4, visible: true }
        ]
      },
      {
        id: 'sec_narrativa',
        title: 'Engrenagem Narrativa & Stakes',
        order: 5,
        fields: [
          { id: 'f_objetivo', label: 'Objetivo Consciente (Want)', type: 'textarea', value: '', icon: 'Target', order: 1, visible: true },
          { id: 'f_necessidade', label: 'Necessidade Inconsciente (Need)', type: 'textarea', value: '', icon: 'Key', order: 2, visible: true },
          { id: 'f_conflito_interno', label: 'Conflito Interno', type: 'textarea', value: '', icon: 'HelpCircle', order: 3, visible: true },
          { id: 'f_conflito_externo', label: 'Conflito Externo / Oposição', type: 'textarea', value: '', icon: 'Swords', order: 4, visible: true },
          { id: 'f_stakes', label: 'O que está em jogo (Stakes)', type: 'textarea', value: '', icon: 'Flame', order: 5, visible: true },
          { id: 'f_segredo', label: 'Segredo Guardado (Autor/Plot)', type: 'textarea', value: '', secrecy: 'autor', icon: 'Lock', order: 6, visible: true }
        ]
      },
      {
        id: 'sec_habilidades',
        title: 'Habilidades & Capacidades',
        order: 6,
        fields: [
          { id: 'f_habilidades', label: 'Talentos e Perícias', type: 'textarea', value: '', icon: 'Tool', order: 1, visible: true },
          { id: 'f_poderes', label: 'Habilidades Sobrenaturais / Sistema Arcano', type: 'textarea', value: '', icon: 'Zap', order: 2, visible: true },
          { id: 'f_limitacoes', label: 'Limitações & Custos', type: 'textarea', value: '', icon: 'XCircle', order: 3, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_lugar',
    name: 'Lugar / Localidade',
    category: 'lugar',
    icon: 'MapPin',
    description: 'Cidades, fortalezas, santuários, ruínas, tavernas e pontos focais de cenas.',
    defaultSections: [
      {
        id: 'sec_dados_lugar',
        title: 'Informações Básicas',
        order: 1,
        fields: [
          { id: 'f_tipo_lugar', label: 'Tipo de Local', type: 'select', value: 'Cidade', options: ['Cidade', 'Vila', 'Fortaleza', 'Templo', 'Ruína', 'Taverna', 'Instalação', 'Santuário', 'Região Selvagem'], icon: 'MapPin', order: 1, visible: true },
          { id: 'f_pais_lugar', label: 'País / Jurisdição', type: 'reference', value: '', referenceTargetType: 'pais', icon: 'Globe', order: 2, visible: true },
          { id: 'f_localizacao', label: 'Coordenadas / Geografia', type: 'text', value: '', icon: 'Navigation', order: 3, visible: true },
          { id: 'f_clima', label: 'Clima & Atmosfera', type: 'text', value: '', icon: 'Cloud', order: 4, visible: true },
          { id: 'f_populacao', label: 'Densidade Populacional', type: 'text', value: '', icon: 'Users', order: 5, visible: true }
        ]
      },
      {
        id: 'sec_desc_lugar',
        title: 'Arquitetura & Descrição Visual',
        order: 2,
        fields: [
          { id: 'f_visao_geral', label: 'Descrição Sensorial', type: 'textarea', value: '', icon: 'Eye', order: 1, visible: true },
          { id: 'f_arquitetura', label: 'Estilo Arquitetônico e Materiais', type: 'textarea', value: '', icon: 'Layers', order: 2, visible: true },
          { id: 'f_pontos_interesse', label: 'Pontos de Destaque', type: 'textarea', value: '', icon: 'Compass', order: 3, visible: true }
        ]
      },
      {
        id: 'sec_sociedade_lugar',
        title: 'Sociedade, História & Mistérios',
        order: 3,
        fields: [
          { id: 'f_governo_local', label: 'Governo & Autoridades Locais', type: 'textarea', value: '', icon: 'Award', order: 1, visible: true },
          { id: 'f_historia_local', label: 'Fundação e Memória Histórica', type: 'textarea', value: '', icon: 'BookOpen', order: 2, visible: true },
          { id: 'f_segredo_local', label: 'Segredos do Local (Autor)', type: 'textarea', value: '', secrecy: 'autor', icon: 'Lock', order: 3, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_pais',
    name: 'País / Nação',
    category: 'pais',
    icon: 'Globe',
    description: 'Estruturas geopolíticas, reinos, impérios e confederações.',
    defaultSections: [
      {
        id: 'sec_governo_pais',
        title: 'Geopolítica & Governo',
        order: 1,
        fields: [
          { id: 'f_capital', label: 'Capital', type: 'text', value: '', icon: 'MapPin', order: 1, visible: true },
          { id: 'f_governo', label: 'Forma de Governo', type: 'text', value: '', icon: 'Briefcase', order: 2, visible: true },
          { id: 'f_lider', label: 'Governante / Chefe de Estado', type: 'reference', value: '', referenceTargetType: 'personagem', icon: 'Crown', order: 3, visible: true },
          { id: 'f_idiomas', label: 'Idiomas Oficiais', type: 'text', value: '', icon: 'MessageSquare', order: 4, visible: true },
          { id: 'f_religioes', label: 'Religiões Predominantes', type: 'text', value: '', icon: 'Sun', order: 5, visible: true }
        ]
      },
      {
        id: 'sec_cultura_pais',
        title: 'Economia, Exército & Cultura',
        order: 2,
        fields: [
          { id: 'f_economia', label: 'Base Econômica & Moeda', type: 'textarea', value: '', icon: 'Coins', order: 1, visible: true },
          { id: 'f_militar', label: 'Poder Militar & Defesa', type: 'textarea', value: '', icon: 'Shield', order: 2, visible: true },
          { id: 'f_costumes', label: 'Costumes & Valores Nacionais', type: 'textarea', value: '', icon: 'Users', order: 3, visible: true },
          { id: 'f_relacoes_ext', label: 'Relações Externas & Tensões', type: 'textarea', value: '', icon: 'Share2', order: 4, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_organizacao',
    name: 'Organização / Facção',
    category: 'organizacao',
    icon: 'Shield',
    description: 'Ordens secretas, corporações, agências, guildas, cultos e governos paralelos.',
    defaultSections: [
      {
        id: 'sec_org_geral',
        title: 'Estrutura & Liderança',
        order: 1,
        fields: [
          { id: 'f_tipo_org', label: 'Tipo de Organização', type: 'text', value: '', icon: 'Tag', order: 1, visible: true },
          { id: 'f_sede', label: 'Sede Principal', type: 'reference', value: '', referenceTargetType: 'lugar', icon: 'MapPin', order: 2, visible: true },
          { id: 'f_lider_org', label: 'Líder / Alto Comando', type: 'reference', value: '', referenceTargetType: 'personagem', icon: 'User', order: 3, visible: true },
          { id: 'f_fundacao', label: 'Data de Fundação', type: 'text', value: '', icon: 'Calendar', order: 4, visible: true },
          { id: 'f_alcance', label: 'Alcance Operacional', type: 'select', value: 'Nacional', options: ['Local', 'Regional', 'Nacional', 'Continental', 'Global', 'Oculto'], icon: 'Globe', order: 5, visible: true }
        ]
      },
      {
        id: 'sec_org_proposito',
        title: 'Doutrina & Operações',
        order: 2,
        fields: [
          { id: 'f_objetivo_publico', label: 'Objetivo Declarado (Público)', type: 'textarea', value: '', icon: 'Target', order: 1, visible: true },
          { id: 'f_objetivo_real', label: 'Verdadeira Agenda (Autor)', type: 'textarea', value: '', secrecy: 'autor', icon: 'Lock', order: 2, visible: true },
          { id: 'f_recursos', label: 'Recursos & Armamentos', type: 'textarea', value: '', icon: 'Briefcase', order: 3, visible: true },
          { id: 'f_membros_chave', label: 'Hierarquia e Papéis', type: 'textarea', value: '', icon: 'Users', order: 4, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_objeto',
    name: 'Objeto / Relíquia',
    category: 'objeto',
    icon: 'Package',
    description: 'Armas lendárias, grimórios, artefatos tecnológicos, cartas cruciais e relíquias.',
    defaultSections: [
      {
        id: 'sec_obj_geral',
        title: 'Identificação & Propriedades',
        order: 1,
        fields: [
          { id: 'f_tipo_obj', label: 'Categoria do Item', type: 'text', value: '', icon: 'Tag', order: 1, visible: true },
          { id: 'f_criador', label: 'Criador / Forjador', type: 'text', value: '', icon: 'Hammer', order: 2, visible: true },
          { id: 'f_material', label: 'Material de Composição', type: 'text', value: '', icon: 'Layers', order: 3, visible: true },
          { id: 'f_portador', label: 'Portador Atual', type: 'reference', value: '', referenceTargetType: 'personagem', icon: 'User', order: 4, visible: true },
          { id: 'f_localizacao_obj', label: 'Paradeiro Atual', type: 'text', value: '', icon: 'MapPin', order: 5, visible: true }
        ]
      },
      {
        id: 'sec_obj_lore',
        title: 'Habilidades & Lore',
        order: 2,
        fields: [
          { id: 'f_poderes_obj', label: 'Efeitos / Poderes Ativos', type: 'textarea', value: '', icon: 'Zap', order: 1, visible: true },
          { id: 'f_preco_obj', label: 'Preço, Efeitos Colaterais ou Maldição', type: 'textarea', value: '', icon: 'Skull', order: 2, visible: true },
          { id: 'f_historia_obj', label: 'Lendas e Trajetória', type: 'textarea', value: '', icon: 'BookOpen', order: 3, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_evento',
    name: 'Evento Histórico',
    category: 'evento',
    icon: 'Calendar',
    description: 'Batalhas, tratados, cataclismos, descobertas, casamentos reais e marcos da trama.',
    defaultSections: [
      {
        id: 'sec_evento_geral',
        title: 'Cronologia & Participantes',
        order: 1,
        fields: [
          { id: 'f_data_evento', label: 'Datação no Mundo', type: 'text', value: '', icon: 'Clock', order: 1, visible: true },
          { id: 'f_local_evento', label: 'Local do Acontecimento', type: 'reference', value: '', referenceTargetType: 'lugar', icon: 'MapPin', order: 2, visible: true },
          { id: 'f_protagonistas_evento', label: 'Figuras Envolvidas', type: 'text', value: '', icon: 'Users', order: 3, visible: true },
          { id: 'f_importancia_evento', label: 'Importância Histórica', type: 'select', value: 'Médio', options: ['Menor', 'Médio', 'Maior', 'Cataclísmico'], icon: 'Flame', order: 4, visible: true }
        ]
      },
      {
        id: 'sec_evento_causa',
        title: 'Desenvolvimento & Consequências',
        order: 2,
        fields: [
          { id: 'f_causa_evento', label: 'Estopim / Causa Raiz', type: 'textarea', value: '', icon: 'HelpCircle', order: 1, visible: true },
          { id: 'f_desdobramento', label: 'Como se Desenrolou', type: 'textarea', value: '', icon: 'Activity', order: 2, visible: true },
          { id: 'f_consequencias_evento', label: 'Impactos e Mudanças no Mundo', type: 'textarea', value: '', icon: 'Share2', order: 3, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_religiao',
    name: 'Religião / Mito',
    category: 'religiao',
    icon: 'Sun',
    description: 'Credos, panteões, cultos heréticos e filosofias sagradas.',
    defaultSections: [
      {
        id: 'sec_religiao_geral',
        title: 'Divindades & Dogmas',
        order: 1,
        fields: [
          { id: 'f_divindades', label: 'Divindades / Entidades Cultuadas', type: 'text', value: '', icon: 'Sun', order: 1, visible: true },
          { id: 'f_textos', label: 'Escrituras & Símbolos Sagrados', type: 'text', value: '', icon: 'Book', order: 2, visible: true },
          { id: 'f_dogma', label: 'Dogma Central e Cosmogonia', type: 'textarea', value: '', icon: 'BookOpen', order: 3, visible: true }
        ]
      },
      {
        id: 'sec_religiao_pratica',
        title: 'Práticas, Ritos & Proibições',
        order: 2,
        fields: [
          { id: 'f_ritos', label: 'Rituais, Preces e Feriados', type: 'textarea', value: '', icon: 'Calendar', order: 1, visible: true },
          { id: 'f_proibicoes', label: 'Tabus & Heresias', type: 'textarea', value: '', icon: 'AlertOctagon', order: 2, visible: true }
        ]
      }
    ]
  },
  {
    id: 'template_magia',
    name: 'Sistema de Poderes / Magia',
    category: 'magia',
    icon: 'Sparkles',
    description: 'Leis da física fantástica, matrizes arcanas e limites de poder.',
    defaultSections: [
      {
        id: 'sec_magia_leis',
        title: 'Princípios & Regras Fundamentais',
        order: 1,
        fields: [
          { id: 'f_origem_poder', label: 'Origem da Força / Energia', type: 'text', value: '', icon: 'Zap', order: 1, visible: true },
          { id: 'f_quem_usa', label: 'Quem Pode Acessar (Critérios)', type: 'text', value: '', icon: 'Users', order: 2, visible: true },
          { id: 'f_custo', label: 'Preço & Consequência do Uso', type: 'textarea', value: '', icon: 'Skull', order: 3, visible: true },
          { id: 'f_limites_rigidos', label: 'Limites Invioláveis (O que NÃO pode fazer)', type: 'textarea', value: '', icon: 'ShieldAlert', order: 4, visible: true }
        ]
      }
    ]
  }
];

export const INITIAL_PROJECT: Project = {
  id: 'proj_default',
  name: 'Meu Primeiro Universo',
  description: '',
  theme: 'preto',
  fontSetting: 'serif',
  createdAt: '2026-09-16T10:00:00.000Z',
  updatedAt: '2026-09-16T10:00:00.000Z'
};

export const INITIAL_ENTITIES: Entity[] = [];

export const INITIAL_RELATIONS: Relation[] = [];

export const INITIAL_TIMELINE: TimelineEvent[] = [];

export const INITIAL_ARCS: CharacterArc[] = [];

export const INITIAL_MOTIVATIONS: CharacterMotivation[] = [];

export const INITIAL_CONFLICTS: StoryConflict[] = [];

export const INITIAL_BEATS: StoryBeat[] = [];

export const INITIAL_SCENES: StoryScene[] = [];

export const INITIAL_SPINE: StorySpine | undefined = undefined;

export const INITIAL_CLUES: ForeshadowingClue[] = [];

export const INITIAL_NOTES: QuickNote[] = [];

export const defaultProject: Project = INITIAL_PROJECT;

export function createDefaultEntityForCategory(category: string, projectId: string): Entity {
  const template = DEFAULT_TEMPLATES.find((t) => t.category === category);

  const sections = template
    ? JSON.parse(JSON.stringify(template.defaultSections))
    : [
        {
          id: `sec_geral_${Date.now()}`,
          title: 'Dados Gerais',
          order: 1,
          fields: [
            { id: `f_desc_${Date.now()}`, label: 'Descrição', type: 'textarea', value: '', order: 1, visible: true },
            { id: `f_notas_${Date.now()}`, label: 'Notas Importantes', type: 'textarea', value: '', order: 2, visible: true }
          ]
        }
      ];

  return {
    id: `ent_${Date.now()}`,
    projectId,
    type: category,
    name: '',
    subtitle: '',
    tags: [],
    status: 'provisorio',
    isFavorite: false,
    sections,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

