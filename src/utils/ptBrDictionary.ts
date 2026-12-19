/**
 * Motor Léxico, Morfológico e Contextual Offline para Português Brasileiro (pt-BR)
 * Projetado para o Story Codex (100% local/offline, zero chamadas de rede ou IA).
 *
 * Arquitetura em três camadas:
 * 1. Léxico validado (210.000+ formas flexionadas via paradigmas nominais/verbais + VERO pt-BR).
 * 2. Derivação morfológica produtiva (ênclise, compostos hifenizados, hiatos em -uir/-air, advérbios em -mente, diminutivos/superlativos).
 * 3. Ranqueamento ortográfico sensível ao contexto sintático da frase (concordância com artigos/pronomes/auxiliares, adjacência de teclado e fonética).
 */

import {
  PT_BR_AR_VERB_STEMS_FC,
  PT_BR_ER_VERB_STEMS_FC,
  PT_BR_IR_VERB_STEMS_FC,
  PT_BR_PAIR_WORDS_FC,
  PT_BR_QUAD_NOMINAL_STEMS_FC,
  PT_BR_SINGLE_WORDS_FC,
} from './ptBrLexiconData';

export interface LexicalCheckResult {
  valid: boolean;
  suggestions: string[];
  reason?: 'accent' | 'typo' | 'orthographic_rule' | 'unknown_word';
}

/**
 * Janela sintática ao redor de uma palavra dentro da mesma oração/frase.
 * Utilizada para desambiguar homógrafos e ranquear sugestões coerentes com o contexto.
 */
export interface WordSentenceContext {
  prev2?: string;
  prev1?: string;
  next1?: string;
  next2?: string;
  isSentenceStart?: boolean;
  afterComma?: boolean;
  beforeQuestionOrExclamation?: boolean;
}

/**
 * Remove acentos gráficos e cedilha preservando letras base.
 */
export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Preserva o padrão de capitalização da palavra original na sugestão.
 */
export function matchWordCase(original: string, suggestion: string): string {
  if (!original || !suggestion) return suggestion;
  if (original.length > 1 && original === original.toUpperCase()) {
    return suggestion.toUpperCase();
  }
  const firstChar = original.charAt(0);
  if (firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
    return suggestion.charAt(0).toUpperCase() + suggestion.slice(1);
  }
  return suggestion;
}

/**
 * Mapa direto de omissão de acentos obrigatórios e erros ortográficos inequívocos em pt-BR.
 * Nota: Homógrafos verbais/nominais frequentes (como "duvida", "publico", "inicio", "ouve", "esta", "pais")
 * NÃO ficam bloqueados cegamente aqui — são tratados pela camada contextual para evitar falsos positivos
 * em frases válidas como "Ele duvida disso", "Eu publico o livro" ou "Ele ouve passos".
 */
export const PT_BR_DIRECT_CORRECTIONS: Record<string, string[]> = {
  // Palavras funcionais, advérbios e pronomes com acentuação obrigatória
  nao: ['não'],
  voce: ['você'],
  voces: ['vocês'],
  tambem: ['também'],
  tanbem: ['também'],
  entao: ['então'],
  alem: ['além'],
  porem: ['porém'],
  atras: ['atrás'],
  atraz: ['atrás'],
  apos: ['após'],
  atraves: ['através'],
  alguem: ['alguém'],
  ninguem: ['ninguém'],
  ninguen: ['ninguém'],
  alguen: ['alguém'],
  ja: ['já'],
  la: ['lá'],
  alias: ['aliás'],
  ate: ['até'],
  tres: ['três'],
  mes: ['mês'],
  ingles: ['inglês'],
  frances: ['francês'],
  portugues: ['português'],
  japones: ['japonês'],
  chines: ['chinês'],
  holandes: ['holandês'],
  campones: ['camponês'],
  marques: ['marquês'],
  burgues: ['burguês'],
  fregues: ['freguês'],
  talves: ['talvez'],
  quiz: ['quis'],
  quizeram: ['quiseram'],
  quizer: ['quiser'],
  fizerão: ['fizeram'],
  fazeram: ['fizeram'],
  trazeram: ['trouxeram'],
  trouceram: ['trouxeram'],
  puderão: ['puderam'],
  ouveram: ['houveram'],
  avia: ['havia'],
  aviam: ['haviam', 'havia'],
  seje: ['seja'],
  sejem: ['sejam'],
  esteje: ['esteja'],
  estejem: ['estejam'],
  menas: ['menos'],
  excessao: ['exceção'],
  excessão: ['exceção'],
  excecao: ['exceção'],
  exessão: ['exceção'],
  exessao: ['exceção'],
  concerteza: ['com certeza'],
  derrepente: ['de repente'],
  porisso: ['por isso'],
  apartir: ['a partir'],
  encima: ['em cima'],
  embaixo: [],
  agente: [],

  // Verbos frequentes sem acento obrigatório
  sao: ['são'],
  estao: ['estão'],
  serao: ['serão'],
  irao: ['irão'],
  terao: ['terão'],
  farao: ['farão'],
  darao: ['darão'],
  virao: ['virão'],
  verao: ['verão'],
  poderao: ['poderão'],
  deverao: ['deverão'],
  ficarao: ['ficarão'],
  mantem: ['mantém'],
  obtem: ['obtém'],
  detem: ['detém'],
  retem: ['retém'],
  convem: ['convém'],
  intervêm: [],
  intervem: ['intervém'],
  provem: ['provém'],
  possuia: ['possuía'],
  possuiam: ['possuíam'],
  caido: ['caído'],
  caida: ['caída'],
  saido: ['saído'],
  saida: ['saída'],
  traido: ['traído'],
  traida: ['traída'],
  destruido: ['destruído'],
  destruida: ['destruída'],
  construido: ['construído'],
  construida: ['construída'],
  incluido: ['incluído'],
  concluido: ['concluído'],
  atribuido: ['atribuído'],
  substituido: ['substituído'],
  distribuido: ['distribuído'],
  proibido: [],

  // Substantivos e adjetivos cotidianos e narrativos sem acento
  historia: ['história'],
  historias: ['histórias'],
  istoria: ['história'],
  memoria: ['memória'],
  memorias: ['memórias'],
  gloria: ['glória'],
  vitoria: ['vitória'],
  vitorias: ['vitórias'],
  familia: ['família'],
  familias: ['famílias'],
  imperio: ['império'],
  imperios: ['impérios'],
  inperio: ['império'],
  misterio: ['mistério'],
  misterios: ['mistérios'],
  misteriso: ['misterioso'],
  palacio: ['palácio'],
  palacios: ['palácios'],
  territorio: ['território'],
  territorios: ['territórios'],
  santuario: ['santuário'],
  santuarios: ['santuários'],
  grimorio: ['grimório'],
  grimorios: ['grimórios'],
  oraculo: ['oráculo'],
  oraculos: ['oráculos'],
  simbolo: ['símbolo'],
  simbolos: ['símbolos'],
  capitulo: ['capítulo'],
  capitulos: ['capítulos'],
  prologo: ['prólogo'],
  epilogo: ['epílogo'],
  dialogo: ['diálogo'],
  dialogos: ['diálogos'],
  cenario: ['cenário'],
  cenarios: ['cenários'],
  adversario: ['adversário'],
  adversarios: ['adversários'],
  mercenario: ['mercenário'],
  mercenarios: ['mercenários'],
  lendario: ['lendário'],
  lendaria: ['lendária'],
  lendarios: ['lendários'],
  imaginario: ['imaginário'],
  solitario: ['solitário'],
  solitaria: ['solitária'],
  contrario: ['contrário'],
  necessario: ['necessário'],
  necessaria: ['necessária'],
  nescessario: ['necessário'],
  nescessário: ['necessário'],
  nescessaria: ['necessária'],
  nescessidade: ['necessidade'],
  extraordinario: ['extraordinário'],
  extraordinaria: ['extraordinária'],
  temporario: ['temporário'],
  voluntario: ['voluntário'],
  hereditario: ['hereditário'],
  literario: ['literário'],
  glossario: ['glossário'],
  calendario: ['calendário'],
  inventario: ['inventário'],
  diario: ['diário'],
  salario: ['salário'],
  armario: ['armário'],
  aquario: ['aquário'],

  exercito: ['exército'],
  exercitos: ['exércitos'],
  seculo: ['século'],
  seculos: ['séculos'],
  epoca: ['época'],
  epocas: ['épocas'],
  heroi: ['herói'],
  herois: ['heróis'],
  heroina: ['heroína'],
  heroinas: ['heroínas'],
  vilao: ['vilão'],
  viloes: ['vilões'],
  capitao: ['capitão'],
  capitaes: ['capitães'],
  anciao: ['ancião'],
  anciaos: ['anciãos', 'anciães'],
  irmao: ['irmão'],
  irmaos: ['irmãos'],
  irma: ['irmã'],
  irmas: ['irmãs'],
  mae: ['mãe'],
  maes: ['mães'],
  orfao: ['órfão'],
  orfa: ['órfã'],
  cidadao: ['cidadão'],
  cidadaos: ['cidadãos'],
  guardiao: ['guardião'],
  guardioes: ['guardiões'],
  campeao: ['campeão'],
  campeoes: ['campeões'],
  dragao: ['dragão'],
  dragoes: ['dragões'],
  vulcao: ['vulcão'],
  vulcoes: ['vulcões'],
  trovao: ['trovão'],
  trovoes: ['trovões'],
  relampago: ['relâmpago'],
  relampagos: ['relâmpagos'],
  escuridao: ['escuridão'],
  solidao: ['solidão'],
  multidao: ['multidão'],
  imensidao: ['imensidão'],
  gratidao: ['gratidão'],
  escravidao: ['escravidão'],
  prisao: ['prisão'],
  mansao: ['mansão'],
  paises: ['países'],
  regiao: ['região'],
  regioes: ['regiões'],
  religiao: ['religião'],
  religioes: ['religiões'],
  rebeliao: ['rebelião'],
  rebelioes: ['rebeliões'],
  legiao: ['legião'],
  legioes: ['legiões'],
  uniao: ['união'],
  reuniao: ['reunião'],
  opiniao: ['opinião'],
  ocasiao: ['ocasião'],
  coracao: ['coração'],
  coracoes: ['corações'],
  amanha: ['amanhã'],
  pessego: ['pêssego'],
  pessegos: ['pêssegos'],
  acucar: ['açúcar'],
  feijao: ['feijão'],
  limao: ['limão'],
  limoes: ['limões'],
  mamao: ['mamão'],
  melao: ['melão'],
  pao: ['pão'],
  paes: ['pães'],

  // Palavras com cedilha frequentemente omitida
  forca: ['força'],
  forcas: ['forças'],
  esperanca: ['esperança'],
  alianca: ['aliança'],
  aliancas: ['alianças'],
  vinganca: ['vingança'],
  mudanca: ['mudança'],
  mudancas: ['mudanças'],
  crianca: ['criança'],
  criancas: ['crianças'],
  lembranca: ['lembrança'],
  lembrancas: ['lembranças'],
  confianca: ['confiança'],
  lideranca: ['liderança'],
  heranca: ['herança'],
  seguranca: ['segurança'],
  presenca: ['presença'],
  doenca: ['doença'],
  doencas: ['doenças'],
  diferenca: ['diferença'],
  diferencas: ['diferenças'],
  sentenca: ['sentença'],
  crenca: ['crença'],
  crencas: ['crenças'],
  ameaca: ['ameaça'],
  ameacas: ['ameaças'],
  cabeca: ['cabeça'],
  comeco: ['começo'],
  endereco: ['endereço'],
  espaco: ['espaço'],
  espacos: ['espaços'],
  braco: ['braço'],
  bracos: ['braços'],
  abraco: ['abraço'],
  abracos: ['abraços'],
  preco: ['preço'],
  precos: ['preços'],
  servico: ['serviço'],
  servicos: ['serviços'],
  justica: ['justiça'],
  feitico: ['feitiço'],
  feiticos: ['feitiços'],
  feiticaria: ['feitiçaria'],
  cacador: ['caçador'],
  cacadora: ['caçadora'],
  cacadores: ['caçadores'],
  esforco: ['esforço'],
  reforco: ['reforço'],
  pescoco: ['pescoço'],
  almoco: ['almoço'],
  almocos: ['almoços'],
  berco: ['berço'],
  terco: ['terço'],
  raca: ['raça'],
  racas: ['raças'],
  praca: ['praça'],
  graca: ['graça'],
  desgraca: ['desgraça'],
  fumaça: [],
  fumaca: ['fumaça'],
  taca: ['taça'],

  // Proparoxítonas e paroxítonas frequentes
  arvore: ['árvore'],
  arvores: ['árvores'],
  agua: ['água'],
  aguas: ['águas'],
  lagrima: ['lágrima'],
  lagrimas: ['lágrimas'],
  pagina: ['página'],
  paginas: ['páginas'],
  musica: ['música'],
  musicas: ['músicas'],
  codigo: ['código'],
  codigos: ['códigos'],
  indice: ['índice'],
  indices: ['índices'],
  numero: ['número'],
  numeros: ['números'],
  unico: ['único'],
  unica: ['única'],
  unicos: ['únicos'],
  unicas: ['únicas'],
  ultimo: ['último'],
  ultima: ['última'],
  ultimos: ['últimos'],
  ultimas: ['últimas'],
  proximo: ['próximo'],
  proxima: ['próxima'],
  proximos: ['próximos'],
  proximas: ['próximas'],
  publicos: ['públicos'],
  publicas: ['públicas'],
  magico: ['mágico'],
  magica: ['mágica'],
  magicos: ['mágicos'],
  magicas: ['mágicas'],
  tragico: ['trágico'],
  tragica: ['trágica'],
  epico: ['épico'],
  epica: ['épica'],
  mitico: ['mítico'],
  mitica: ['mítica'],
  politico: ['político'],
  politica: ['política'],
  politicos: ['políticos'],
  historico: ['histórico'],
  historica: ['histórica'],
  historicos: ['históricos'],
  cientifico: ['científico'],
  cientifica: ['científica'],
  economico: ['econômico'],
  economica: ['econômica'],
  fisico: ['físico'],
  fisica: ['física'],
  quimico: ['químico'],
  quimica: ['química'],
  classico: ['clássico'],
  classica: ['clássica'],
  romantico: ['romântico'],
  romantica: ['romântica'],
  dramatico: ['dramático'],
  dramatica: ['dramática'],
  misterioso: [],
  rapido: ['rápido'],
  rapida: ['rápida'],
  timido: ['tímido'],
  timida: ['tímida'],
  palido: ['pálido'],
  palida: ['pálida'],
  solido: ['sólido'],
  solida: ['sólida'],
  liquido: ['líquido'],
  lucida: ['lúcida'],
  lucido: ['lúcido'],
  nitido: ['nítido'],
  nitida: ['nítida'],
  umido: ['úmido'],
  umida: ['úmida'],
  arido: ['árido'],
  arida: ['árida'],
  gelido: ['gélido'],
  gelida: ['gélida'],
  esplendido: ['esplêndido'],
  esplendida: ['esplêndida'],
  magnifico: ['magnífico'],
  magnifica: ['magnífica'],
  legitimo: ['legítimo'],
  legitima: ['legítima'],
  intimo: ['íntimo'],
  intima: ['íntima'],
  minimo: ['mínimo'],
  minima: ['mínima'],
  maximo: ['máximo'],
  maxima: ['máxima'],
  otimo: ['ótimo'],
  otima: ['ótima'],
  pessimo: ['péssimo'],
  pessima: ['péssima'],
  anonimo: ['anônimo'],
  anonima: ['anônima'],
  sinonimo: ['sinônimo'],
  antonimo: ['antônimo'],
  jerarquia: ['hierarquia'],
  ierarquia: ['hierarquia'],

  facil: ['fácil'],
  faceis: ['fáceis'],
  dificil: ['difícil'],
  dificeis: ['difíceis'],
  util: ['útil'],
  uteis: ['úteis'],
  inutil: ['inútil'],
  inuteis: ['inúteis'],
  fragil: ['frágil'],
  frageis: ['frágeis'],
  fertil: ['fértil'],
  ferteis: ['férteis'],
  agil: ['ágil'],
  ageis: ['ágeis'],
  habil: ['hábil'],
  habeis: ['hábeis'],
  debil: ['débil'],
  docil: ['dócil'],
  fosseis: ['fósseis'],
  fossil: ['fóssil'],
  estéril: [],
  esteril: ['estéril'],
  movel: ['móvel'],
  moveis: ['móveis'],
  imovel: ['imóvel'],
  imoveis: ['imóveis'],
  automovel: ['automóvel'],
  impossivel: ['impossível'],
  impossiveis: ['impossíveis'],
  possivel: ['possível'],
  possiveis: ['possíveis'],
  incrivel: ['incrível'],
  incriveis: ['incríveis'],
  terrivel: ['terrível'],
  horrivel: ['horrível'],
  visivel: ['visível'],
  invisivel: ['invisível'],
  sensivel: ['sensível'],
  provavel: ['provável'],
  improvavel: ['improvável'],
  responsavel: ['responsável'],
  agradavel: ['agradável'],
  confortavel: ['confortável'],
  inevitavel: ['inevitável'],
  implacavel: ['implacável'],
  vulneravel: ['vulnerável'],

  espirito: ['espírito'],
  espiritos: ['espíritos'],
  demonio: ['demônio'],
  demonios: ['demônios'],
  genio: ['gênio'],
  genios: ['gênios'],
  silencio: ['silêncio'],
  incendio: ['incêndio'],
  incendios: ['incêndios'],
  premio: ['prêmio'],
  premios: ['prêmios'],
  dominio: ['domínio'],
  dominios: ['domínios'],
  destino: [],
  designio: ['desígnio'],
  designios: ['desígnios'],
  exilio: ['exílio'],
  auxilio: ['auxílio'],
  concilio: ['concílio'],
  vestigio: ['vestígio'],
  vestigios: ['vestígios'],
  prestigio: ['prestígio'],
  prodígio: [],
  prodigio: ['prodígio'],
  refugio: ['refúgio'],
  pressagio: ['presságio'],
  pressagios: ['presságios'],
  prenuncio: ['prenúncio'],
  prenuncios: ['prenúncios'],
  sacrificio: ['sacrifício'],
  sacrificios: ['sacrifícios'],
  beneficio: ['benefício'],
  beneficios: ['benefícios'],
  edificio: ['edifício'],
  edificios: ['edifícios'],
  oficio: ['ofício'],
  indicio: ['indício'],
  indicios: ['indícios'],
  precipicio: ['precipício'],
  feitiço: [],
  privilegio: ['privilégio'],
  previlegio: ['privilégio'],
  previlégio: ['privilégio'],
  sortilegio: ['sortilégio'],
  colegio: ['colégio'],
  relogio: ['relógio'],
  elogio: [],
  juizo: ['juízo'],
  prejuizo: ['prejuízo'],
  ruina: ['ruína'],
  ruinas: ['ruínas'],
  egoista: ['egoísta'],
  altruista: ['altruísta'],
  ateista: ['ateísta'],
  paraíso: [],
  paraiso: ['paraíso'],
  bau: ['baú'],
  baus: ['baús'],
  saude: ['saúde'],
  ataude: ['ataúde'],
  conteudo: ['conteúdo'],
  conteudos: ['conteúdos'],
  miudo: ['miúdo'],
  graudo: ['graúdo'],
  viuvo: ['viúvo'],
  viuva: ['viúva'],
  subito: ['súbito'],
  subita: ['súbita'],
  sudito: ['súdito'],
  suditos: ['súditos'],
  tumulo: ['túmulo'],
  tumulos: ['túmulos'],
  cupula: ['cúpula'],
  cupulas: ['cúpulas'],
  bussola: ['bússola'],
  peninsula: ['península'],
  insula: ['ínsula'],
  crepusculo: ['crepúsculo'],
  minusculo: ['minúsculo'],
  maiusculo: ['maiúsculo'],
  musculo: ['músculo'],
  obstaculo: ['obstáculo'],
  obstaculos: ['obstáculos'],
  espetaculo: ['espetáculo'],
  milagre: [],
  pinaculo: ['pináculo'],
  tabernaculo: ['tabernáculo'],
  receptaculo: ['receptáculo'],
  vinculo: ['vínculo'],
  vinculos: ['vínculos'],
  circulo: ['círculo'],
  circulos: ['círculos'],
  titulo: ['título'],
  titulos: ['títulos'],
  subtitulo: ['subtítulo'],
  angulo: ['ângulo'],
  triangulo: ['triângulo'],
  pendulo: ['pêndulo'],
  escandalo: ['escândalo'],
  vandalo: ['vândalo'],
  lampada: ['lâmpada'],
  camera: ['câmera'],
  camara: ['câmara'],
  piramide: ['pirâmide'],
  piramides: ['pirâmides'],
  catastrofe: ['catástrofe'],
  metropole: ['metrópole'],
  necropole: ['necrópole'],
  acropole: ['acrópole'],
  arquetipo: ['arquétipo'],
  arquetipos: ['arquétipos'],
  prototipo: ['protótipo'],
  fenomeno: ['fenômeno'],
  fenomenos: ['fenômenos'],
  folego: ['fôlego'],
  transeunte: [],
  relâmpago: [],
  astrologo: ['astrólogo'],
  astronomo: ['astrônomo'],
  filosofo: ['filósofo'],
  arqueologo: ['arqueólogo'],
  teologo: ['teólogo'],
  principe: ['príncipe'],
  principes: ['príncipes'],
  lider: ['líder'],
  lideres: ['líderes'],
  carater: ['caráter'],
  martir: ['mártir'],
  martires: ['mártires'],
  cadaver: ['cadáver'],
  cadaveres: ['cadáveres'],
  ambar: ['âmbar'],
  nectar: ['néctar'],
  eter: ['éter'],
  zenite: ['zênite'],
  apocrifo: ['apócrifo'],
  efemero: ['efêmero'],
  efemera: ['efêmera'],

  // Erros fonéticos e de digitação comuns em narrativa
  guereiro: ['guerreiro'],
  guereira: ['guerreira'],
  guereiros: ['guerreiros'],
  cavalerio: ['cavaleiro'],
  cavalero: ['cavaleiro'],
  feiticero: ['feiticeiro'],
  feitisero: ['feiticeiro'],
  prisionero: ['prisioneiro'],
  verdadero: ['verdadeiro'],
  verdadera: ['verdadeira'],
  primero: ['primeiro'],
  primera: ['primeira'],
  tercero: ['terceiro'],
  tercera: ['terceira'],
  companhero: ['companheiro'],
  conpanheiro: ['companheiro'],
  mensajero: ['mensageiro'],
  mensagero: ['mensageiro'],
  estranjero: ['estrangeiro'],
  estrangero: ['estrangeiro'],
  herdero: ['herdeiro'],
  erdeiro: ['herdeiro'],
  assasino: ['assassino'],
  assasina: ['assassina'],
  assasinos: ['assassinos'],
  assasinato: ['assassinato'],
  conhesimento: ['conhecimento'],
  conhecimeto: ['conhecimento'],
  conciencia: ['consciência'],
  conciência: ['consciência'],
  consciencia: ['consciência'],
  obcessao: ['obsessão'],
  obcessão: ['obsessão'],
  assensao: ['ascensão'],
  assensão: ['ascensão'],
  discobrir: ['descobrir'],
  esplorar: ['explorar'],
  esplicar: ['explicar'],
  esplosao: ['explosão'],
  esplosão: ['explosão'],
  extranho: ['estranho'],
  extranha: ['estranha'],
  abitante: ['habitante'],
  abitantes: ['habitantes'],
  abitar: ['habitar'],
  orizonte: ['horizonte'],
  umano: ['humano'],
  umanos: ['humanos'],
  umanidade: ['humanidade'],
  onra: ['honra'],
  enchergar: ['enxergar'],
  mecher: ['mexer'],
  mecheu: ['mexeu'],
  brucha: ['bruxa'],
  feichado: ['fechado'],
  pesquiza: ['pesquisa'],
  pesquizar: ['pesquisar'],
  analizar: ['analisar'],
  paralizar: ['paralisar'],
  atrazado: ['atrasado'],
  atrazar: ['atrasar'],
  personajen: ['personagem'],
  personagen: ['personagem'],
  personajem: ['personagem'],
  catselo: ['castelo'],
  epsada: ['espada'],
  floresat: ['floresta'],
  montnaha: ['montanha'],
  batlaha: ['batalha'],
  segerdo: ['segredo'],
  anitgo: ['antigo'],
  caminhvva: ['caminhava'],

  // Abreviações informais
  vc: ['você'],
  vcs: ['vocês'],
  tb: ['também'],
  tbm: ['também'],
  pq: ['porque', 'por que'],
  qdo: ['quando'],
  mto: ['muito'],
  mtos: ['muitos'],
  cmg: ['comigo'],
  ctg: ['contigo'],
};

/**
 * Formas em -o que são válidas como 1ª pessoa do singular verbal quando precedidas por "eu"
 * (ex.: "eu numero as páginas", "eu exercito a paciência", "eu dialogo com todos").
 */
const FIRST_PERSON_VERB_EXCEPTIONS = new Set([
  'numero',
  'exercito',
  'capitulo',
  'dialogo',
  'liquido',
  'intimo',
  'legitimo',
  'silencio',
  'beneficio',
  'privilegio',
  'auxilio',
  'refugio',
  'oficio',
  'vinculo',
  'circulo',
  'titulo',
  'rotulo',
  'estimulo',
  'acumulo',
]);

/**
 * Palavras onde a terminação -encia / -ancia também é forma verbal legítima na 3ª pessoa
 * (ex.: "ele influencia", "ela presencia", "isso evidencia", "ele distancia").
 */
const VERB_AMBIGUOUS_ENCIA_ANCIA = new Set([
  'influencia',
  'evidencia',
  'presencia',
  'silencia',
  'vivencia',
  'gerencia',
  'diferencia',
  'reverencia',
  'providencia',
  'negligencia',
  'sentencia',
  'cadencia',
  'agencia',
  'credencia',
  'licencia',
  'sequencia',
  'distancia',
  'financia',
  'instancia',
  'substancia',
  'circunstancia',
  'melancia',
  'melancias',
]);

/**
 * Vocabulário nuclear de alta frequência (cotidiano + literário + verbos irregulares completos).
 * Todas estas palavras entram tanto no conjunto válido quanto no Tier-1 de prioridade de sugestão.
 */
const PT_BR_TIER1_HIGH_FREQ_RAW = `
a à ao aos àquele àquela àqueles àquelas àquilo as às
e é ou mas nem pois que se como quando onde porque porquê porém todavia contudo entretanto logo portanto
eu tu ele ela você nós vós eles elas vocês me te se nos vos lhe lhes mim ti si comigo contigo consigo conosco convosco
meu minha meus minhas teu tua teus tuas seu sua seus suas nosso nossa nossos nossas vosso vossa vossos vossas
este esta estes estas isto esse essa esses essas isso aquele aquela aqueles aquelas aquilo mesmo mesma mesmos mesmas próprio própria próprios próprias
um uma uns umas o os de do da dos das dum duma duns dumas em no na nos nas num numa nuns numas por pelo pela pelos pelas
para pra pro pras pros com sem sob sobre perante ante após até contra desde entre trás durante mediante conforme segundo
não sim já ainda nunca jamais sempre também só somente apenas talvez quase muito muita muitos muitas pouco pouca poucos poucas
mais menos tão tanto tanta tantos tantas quanto quanta quantos quantas bem mal melhor pior maior menor todo toda todos todas tudo nada alguém ninguém cada qualquer quaisquer outro outra outros outras

sou és é somos sois são era eras éramos éreis eram fui foste foi fomos fostes foram fora foras fôramos foram serei serás será seremos serão seria serias seríamos seriam seja sejas sejamos sejam fosse fosses fôssemos fossem for fores formos forem ser seres sermos serem sendo sido
estou estás está estamos estais estão estava estavas estávamos estavam estive estiveste esteve estivemos estiveram estivera estarei estará estaremos estarão estaria estariam esteja estejam estivesse estivessem estiver estiverem estar estando estado
tenho tens tem temos tendes têm tinha tinhas tínhamos tinham tive tiveste teve tivemos tiveram tivera terei terá teremos terão teria teriam tenha tenham tivesse tivessem tiver tiverem ter tendo tido
hei hás há havemos hão havia havias havíamos haviam houve houveste houveram houvera haverá haverão haveria haveriam haja hajam houvesse houvessem houver houverem haver havendo havido
vou vais vai vamos ides vão ia ias íamos iam fui foi fomos foram irei irás irá iremos irão iria irias iríamos iriam vá vás vamos vão fosse fossem for forem ir indo ido ida idos idas
venho vens vem vimos vindes vêm vinha vinhas tínhamos vinham vim vieste veio viemos vieram viera virei virá viremos virão viria viriam venha venham viesse viessem vier vierem vir vindo vinda vindos vindas
vejo vês vê vemos vedes veem via vias víamos viam vi viste viu vimos viram vira verei verá veremos verão veria veriam veja vejam visse vissem vir virem ver vendo visto vista vistos vistas
dou dás dá damos dais dão dava davas dávamos davam dei deste deu demos deram dera darei dará daremos darão daria dariam dê dês demos deem desse desses déssemos dessem der deres dermos derem dar dando dado dada dados dadas
digo dizes diz dizemos dizeis dizem dizia diziam disse disseste dissemos disseram dissera direi dirá diremos dirão diria diriam diga digam dissesse dissessem disser disserem dizer dizendo dito dita ditos ditas
faço fazes faz fazemos fazeis fazem fazia faziam fiz fizeste fez fizemos fizeram fizera farei fará faremos farão faria fariam faça façam fizesse fizessem fizer fizerem fazer fazendo feito feita feitos feitas
posso podes pode podemos podeis podem podia podiam pude pudeste pôde pudemos puderam pudera poderei poderá poderemos poderão poderia poderiam possa possam pudesse pudessem puder puderem poder podendo podido
quero queres quer queremos quereis querem queria queriam quis quiseste quisemos quiseram quisera quererei quererá quereremos quererão quereria quereriam queira queiram quisesse quisessem quiser quiserem querer querendo querido querida
sei sabes sabe sabemos sabeis sabem sabia sabias sabíamos sabiam soube soubeste soubemos souberam soubera saberei saberá saberemos saberão saberia saberiam saiba saibam soubesse soubessem souber souberem saber sabendo sabido
ponho pões põe pomos pondes põem punha punham pus puseste pôs pusemos puseram pusera porei porá poremos porão poria poriam ponha ponham pusesse pusessem puser puserem pôr pondo posto posta postos postas
trago trazes traz trazemos trazeis trazem trazia traziam trouxe trouxeste trouxemos trouxeram trouxera trarei trará traremos trarão traria trariam traga tragam trouxesse trouxessem trouxer trouxerem trazer trazendo trazido trazida
caibo cabes cabe cabemos cabem cabia cabiam coube couberam caberá caberia caiba caibam coubesse couber caber cabido
ouço ouves ouve ouvimos ouvem ouvia ouviam ouvi ouviu ouviram ouvirá ouviria ouça ouçam ouvisse ouvir ouvindo ouvido ouvida
peço pedes pede pedimos pedem pedia pediam pedi pediu pediram pedirá pediria peça peçam pedisse pedir pedindo pedido pedida
meço medes mede medimos medem media mediam medi mediu mediram medirá mediria meça meçam medisse medir medindo medido medida
rio ris ri rimos riem ria riam ri riu riram rirá riria ria riam risse rir rindo rido sorrio sorri sorrimos sorriem sorriu sorriram sorrindo sorrir
leio lês lê lemos leem lia liam li leu lemos leram lerei lerá lerão leria leia leiam lesse ler lendo lido lida
creio crês crê cremos creem cria criam cri creu creram crerá creria creia creiam cresse crer crendo crido
perco perdes perde perdemos perdem perdia perdiam perdi perdeu perderam perderá perderia perca percam perdesse perder perdendo perdido perdida
valho vales vale valemos valem valia valiam vali valeu valeram valerá valeria valha valham valesse valer valendo valido
durmo dormes dorme dormimos dormem dormia dormiam dormi dormiu dormiram dormirá dormiria durma durmam dormisse dormir dormindo dormido
cubro cobres cobre cobrimos cobrem cobria cobriam cobri cobriu cobriram cobrirá cobriria cubra cubram cobrisse cobrir cobrindo coberto coberta cobertos cobertas descubro descobre descobriu descobriram descoberto descoberta
abro abres abre abrimos abrem abria abriam abri abriu abriram abrirá abriria abra abram abrisse abrir abrindo aberto aberta abertos abertas
fujo foges foge fugimos fogem fugia fugiam fugi fugiu fugiram fugirá fugiria fuja fujam fugisse fugir fugindo fugido
subo sobes sobe subimos sobem subia subiam subi subiu subiram subirá subiria suba subam subisse subir subindo subido
sigo segues segue seguimos seguem seguia seguiam segui seguiu seguiram seguirá seguiria siga sigam seguisse seguir seguindo seguido seguida
sinto sentes sente sentimos sentem sentia sentiam senti sentiu sentiram sentirá sentiria sinta sintam sentisse sentir sentindo sentido sentida
sirvo serves serve servimos servem servia serviam servi serviu serviram servirá serviria sirva sirvam servisse servir servindo servido
isto aquilo outrem algures alhures nenhures outrora amiúde quiçá

gosto gostos gosta gostas gostamos gostam gostava gostavas gostávamos gostavam gostei gostou gostaram gostara gostarei gostará gostarão gostaria gostariam goste gostem gostasse gostassem gostar gostando gostado gostada gostoso gostosa gostosos gostosas
fruta frutas fruto frutos fruteira fruteiras frutífero frutífera maçã maçãs banana bananas laranja laranjas uva uvas morango morangos pêssego pêssegos pera peras limão limões melancia melancias abacaxi abacaxis manga mangas mamão mamões melão melões ameixa ameixas cereja cerejas figo figos goiaba goiabas caju cajus coco cocos maracujá maracujás açaí jabuticaba amora amoras framboesa romã tâmara castanha noz nozes amêndoa avelã
comida comidas bebida bebidas alimento alimentos refeição refeições almoço almoços jantar jantares café cafés chá chás leite água águas suco sucos vinho vinhos cerveja pão pães bolo bolos arroz feijão carne carnes peixe peixes frango frangos ovo ovos queijo queijos manteiga açúcar sal pimenta tempero sopa sopas salada saladas prato pratos copo copos xícara xícaras colher faca garfo panela mesa cadeira cozinha forno fogo
sabor sabores cheiro cheiros aroma aromas doce doces salgado salgada azedo azeda amargo amarga fresco fresca frescos frescas maduro madura maduros maduras verde verdes podre podres quente quentes frio fria frios frias morno morna
casa casas quarto quartos sala salas porta portas janela janelas parede paredes chão teto telhado escada escadas corredor jardim quintal rua ruas avenida praça bairro cidade cidades vila aldeia país países mundo terra terras campo campos fazenda sítio estrada caminho caminhos ponte pontes
homem homens mulher mulheres pessoa pessoas gente criança crianças menino meninos menina meninas jovem jovens adulto adultos idoso idosa velho velha velhos velhas pai pais mãe mães filho filhos filha filhas irmão irmãos irmã irmãs avô avó avós tio tia primo prima sobrinho sobrinha marido esposa amigo amigos amiga amigas vizinho vizinha colega colegas
corpo cabeça rosto olho olhos orelha nariz boca lábio lábios dente dentes língua pescoço ombro ombros braço braços mão mãos dedo dedos peito coração costas barriga perna pernas joelho pé pés pele sangue osso ossos voz vozes sorriso sorrisos lágrima lágrimas olhar abraço abraços beijo beijos passo passos gesto gestos
tempo tempos dia dias noite noites manhã manhãs tarde tardes madrugada hora horas minuto minutos segundo segundos semana semanas mês meses ano anos século séculos era eras hoje ontem anteontem amanhã agora cedo tarde logo antes depois durante sempre nunca
vida vidas morte mortes amor ódio alegria tristeza medo coragem raiva paz guerra sonho sonhos ideia ideias pensamento pensamentos memória memórias lembrança lembranças história histórias palavra palavras nome nomes livro livros carta cartas página páginas papel caneta lápis texto textos frase frases pergunta perguntas resposta respostas verdade mentira segredo segredos dúvida dúvidas certeza sorte azar problema problemas solução soluções trabalho emprego dinheiro preço valor conta carro carros ônibus trem avião navio barco bicicleta viagem viagens férias escola aula professor professora aluno aluna médico hospital saúde doença remédio
rei reis rainha príncipe princesa reino reinos império impérios castelo castelos palácio torre muralha fortaleza templo santuário cidade cidadela guerreiro guerreira guerreiros cavaleiro cavaleiros soldado soldados exército exércitos guarda guardião capitão líder herói heroína vilão mago feiticeiro bruxa sacerdote monge ladrão assassino caçador mercenário viajante navegador estrangeiro aliado inimigo rival mestre aprendiz
espada espadas lâmina escudo lança arco flecha punhal machado armadura elmo manto coroa anel colar cálice cristal pedra pedras ouro prata ferro aço bronze fogo chamas gelo vento ventos chuva tempestade trovão relâmpago nuvem nuvens céu sol lua estrela estrelas mar oceano rio rios lago ilha montanha montanhas colina vale caverna abismo floresta florestas árvore árvores flor flores folha folhas raiz sombra sombras luz escuridão névoa neblina poeira areia
magia feitiço encanto maldição bênção profecia ritual pacto runa runas símbolo símbolos oráculo relíquia artefato grimório pergaminho crônica lenda mito destino alma espírito demônio deus deusa dragão criatura monstro lobo corvo cavalo serpente
bom boa bons boas mau má maus más grande grandes pequeno pequena pequenos pequenas alto alta altos altas baixo baixa baixos baixas longo longa longos longas curto curta curtos curtas largo larga estreito estreita forte fortes fraco fraca novo nova novos novas antigo antiga antigos antigas belo bela belos belas bonito bonita feio feia claro clara escuro escura limpo limpa sujo suja cheio cheia vazio vazia aberto aberta fechado fechada vivo viva morto morta certo certa errado errada fácil difícil possível impossível necessário importante principal real verdadeiro falso livre preso sozinho junto rápido lento calmo tranquilo silencioso perigoso seguro rico pobre feliz triste cansado cansada doente pronto pronta capaz
`;

/**
 * Radicais de verbos em -uir / -air / -oer que formam hiato acentuado em pt-BR
 * (ex.: reconstruíam, possuía, caído, saíram, atraído, incluído, concluíram, moído).
 */
const PT_BR_HIATUS_IR_STEMS = [
  'atribu', 'contribu', 'distribu', 'retribu',
  'constru', 'reconstru', 'desconstru', 'destru', 'instru', 'obstru', 'desobstru',
  'constitu', 'reconstitu', 'institu', 'restitu', 'substitu', 'prostitu', 'destitu',
  'inclu', 'exclu', 'conclu', 'reclu',
  'possu', 'evolu', 'dilu', 'polu', 'absolu', 'ablu',
  'diminu', 'flu', 'influ', 'conflu', 'reflu', 'aflu', 'ru', 'usufru', 'anu', 'exim',
  'ca', 'reca', 'deca', 'descai',
  'sa', 'sobressa',
  'tra', 'atra', 'distra', 'subtra', 'extra', 'contra', 'abstra', 'retra', 'protra',
  'esva',
];

const HIATUS_IR_ENDINGS = [
  'o', 'i', 'is', 'imos', 'em',
  'ía', 'ías', 'íamos', 'íam',
  'í', 'íste', 'iu', 'íram',
  'íra', 'íras', 'íramos',
  'irei', 'irás', 'irá', 'iremos', 'irão',
  'iria', 'irias', 'iríamos', 'iriam',
  'a', 'as', 'amos', 'am',
  'ísse', 'ísses', 'íssemos', 'íssem',
  'ir', 'ires', 'irmos', 'irem',
  'indo', 'ído', 'ída', 'ídos', 'ídas',
];

/**
 * Verbos derivados de pôr, ter e vir (seguem acentuação e irregularidades próprias).
 */
const POR_COMPOUND_PREFIXES = [
  'com', 'decom', 'recom', 'im', 'pro', 'su', 'pressu', 'dis', 'indis',
  'ex', 'o', 're', 'sobre', 'trans', 'de', 'pos', 'ante', 'inter', 'contra', 'justa',
];
const POR_COMPOUND_ENDINGS = [
  'ponho', 'pões', 'põe', 'pomos', 'põem',
  'punha', 'punhas', 'púnhamos', 'punham',
  'pus', 'puseste', 'pôs', 'pusemos', 'puseram',
  'pusera', 'puseras', 'puséramos',
  'porei', 'porás', 'porá', 'poremos', 'porão',
  'poria', 'porias', 'poríamos', 'poriam',
  'ponha', 'ponhas', 'ponhamos', 'ponham',
  'pusesse', 'pusesses', 'puséssemos', 'pusessem',
  'puser', 'puseres', 'pusermos', 'puserem',
  'por', 'pores', 'pormos', 'porem',
  'pondo', 'posto', 'posta', 'postos', 'postas',
];

const TER_COMPOUND_PREFIXES = ['con', 'man', 'ob', 'de', 're', 'abs', 'entre', 'sus'];
const TER_COMPOUND_ENDINGS = [
  'tenho', 'tens', 'tém', 'temos', 'têm',
  'tinha', 'tinhas', 'tínhamos', 'tinham',
  'tive', 'tiveste', 'teve', 'tivemos', 'tiveram',
  'tivera', 'tiveras', 'tivéramos',
  'terei', 'terás', 'terá', 'teremos', 'terão',
  'teria', 'terias', 'teríamos', 'teriam',
  'tenha', 'tenhas', 'tenhamos', 'tenham',
  'tivesse', 'tivesses', 'tivéssemos', 'tivessem',
  'tiver', 'tiveres', 'tivermos', 'tiverem',
  'ter', 'teres', 'termos', 'terem',
  'tendo', 'tido', 'tida', 'tidos', 'tidas',
];

const VIR_COMPOUND_PREFIXES = ['con', 'inter', 'pro', 'ad', 'sobre', 'descon', 're'];
const VIR_COMPOUND_ENDINGS = [
  'venho', 'vens', 'vém', 'vimos', 'vêm',
  'vinha', 'vinhas', 'vínhamos', 'vinham',
  'vim', 'vieste', 'veio', 'viemos', 'vieram',
  'viera', 'vieras', 'viéramos',
  'virei', 'virás', 'virá', 'viremos', 'virão',
  'viria', 'virias', 'viríamos', 'viriam',
  'venha', 'venhas', 'venhamos', 'venham',
  'viesse', 'viesses', 'viéssemos', 'viessem',
  'vier', 'vieres', 'viermos', 'vierem',
  'vir', 'vires', 'virmos', 'virem',
  'vindo', 'vinda', 'vindos', 'vindas',
];

/**
 * Desinências regulares de 1ª, 2ª e 3ª conjugações para verificação O(1) em radicais validados.
 */
const AR_ENDINGS_BACK = new Set([
  'o', 'as', 'a', 'amos', 'am',
  'ava', 'avas', 'ávamos', 'avam',
  'aste', 'ou', 'aram',
  'ara', 'aras', 'áramos',
  'arei', 'arás', 'ará', 'aremos', 'arão',
  'aria', 'arias', 'aríamos', 'ariam',
  'asse', 'asses', 'ássemos', 'assem',
  'ar', 'ares', 'armos', 'arem',
  'ando', 'ado', 'ada', 'ados', 'adas',
]);
const AR_ENDINGS_FRONT = new Set(['ei', 'e', 'es', 'emos', 'em']);

const ER_ENDINGS_BACK = new Set(['o', 'a', 'as', 'amos', 'am']);
const ER_ENDINGS_FRONT = new Set([
  'es', 'e', 'emos', 'em',
  'ia', 'ias', 'íamos', 'iam',
  'i', 'este', 'eu', 'eram',
  'era', 'eras', 'êramos',
  'erei', 'erás', 'erá', 'eremos', 'erão',
  'eria', 'erias', 'eríamos', 'eriam',
  'esse', 'esses', 'êssemos', 'essem',
  'er', 'eres', 'ermos', 'erem',
  'endo', 'ido', 'ida', 'idos', 'idas',
]);

const IR_ENDINGS_BACK = new Set(['o', 'a', 'as', 'amos', 'am']);
const IR_ENDINGS_FRONT = new Set([
  'es', 'e', 'imos', 'em',
  'ia', 'ias', 'íamos', 'iam',
  'i', 'iste', 'iu', 'iram',
  'ira', 'iras', 'íramos',
  'irei', 'irás', 'irá', 'iremos', 'irão',
  'iria', 'irias', 'iríamos', 'iriam',
  'isse', 'isses', 'íssemos', 'issem',
  'ir', 'ires', 'irmos', 'irem',
  'indo', 'ido', 'ida', 'idos', 'idas',
]);

const ALL_SORTED_VERB_ENDINGS = Array.from(
  new Set([
    ...AR_ENDINGS_BACK,
    ...AR_ENDINGS_FRONT,
    ...ER_ENDINGS_BACK,
    ...ER_ENDINGS_FRONT,
    ...IR_ENDINGS_BACK,
    ...IR_ENDINGS_FRONT,
  ])
).sort((a, b) => b.length - a.length);

const ENCLITIC_PRONOUNS = new Set([
  'me', 'te', 'se', 'o', 'a', 'os', 'as', 'lo', 'la', 'los', 'las', 'no', 'na', 'nos', 'nas', 'lhe', 'lhes',
]);

const VALID_COMPOUND_PREFIXES = new Set([
  'pré', 'pós', 'pró', 'recém', 'além', 'aquém', 'sem', 'ex', 'vice', 'soto', 'grão', 'grã',
  'auto', 'anti', ' contra', 'extra', 'infra', 'intra', 'neo', 'proto', 'pseudo', 'semi', 'supra', 'ultra',
  'super', 'hiper', 'inter', 'sub', 'sob', 'co', 're', 'bem', 'mal', 'não',
]);

/**
 * Radicais frequentes para expandir as flexões mais usadas diretamente nos buckets de sugestão rápida.
 */
const FREQUENT_AR_SUGGESTION_STEMS = [
  'acab', 'aceit', 'ach', 'acompanh', 'acord', 'acredit', 'ajud', 'alcanç', 'aliment', 'almoç',
  'am', 'ameaç', 'and', 'apag', 'apanh', 'apert', 'apoi', 'apont', 'apresent', 'aproxim',
  'arm', 'arranc', 'arrast', 'arrisc', 'assin', 'assust', 'atac', 'atravess', 'aument', 'avanç',
  'avis', 'abraç', 'brilh', 'brinc', 'busc', 'caç', 'caminh', 'cans', 'cant', 'carreg',
  'cas', 'caus', 'cerc', 'cham', 'cheg', 'chor', 'começ', 'compar', 'complet', 'compr',
  'confi', 'confirm', 'conquist', 'cont', 'continu', 'convers', 'convid', 'cort', 'cozinh', 'cri',
  'cruz', 'cuid', 'culp', 'cur', 'cust', 'danç', 'deix', 'demor', 'derrot', 'desej',
  'desenh', 'despert', 'dobr', 'domin', 'dur', 'empunh', 'empurr', 'encant', 'encontr', 'enfrent',
  'engan', 'ensin', 'entreg', 'entr', 'envi', 'err', 'escap', 'escut', 'esforç', 'espalh',
  'esper', 'estud', 'evit', 'explic', 'explor', 'fal', 'falh', 'falt', 'fech', 'fic',
  'forç', 'forj', 'form', 'frut', 'ganh', 'gast', 'gir', 'gost', 'govern', 'grit',
  'guard', 'gui', 'habit', 'herd', 'imagin', 'import', 'indic', 'inform', 'inici', 'inspir',
  'jog', 'julg', 'junt', 'jur', 'lanç', 'lav', 'lembr', 'lev', 'levant', 'libert',
  'lig', 'limp', 'lut', 'mand', 'marc', 'mat', 'melhor', 'mergulh', 'mor', 'mostr',
  'mud', 'murmur', 'nad', 'narr', 'naveg', 'neg', 'not', 'obrig', 'observ', 'ocup',
  'olh', 'pag', 'par', 'particip', 'pass', 'peg', 'pens', 'perdo', 'pergunt', 'pesquis',
  'pint', 'pis', 'planej', 'plant', 'prepar', 'precis', 'procur', 'prov', 'public', 'pul',
  'pux', 'queim', 'quebr', 'realiz', 'record', 'recus', 'rein', 'relat', 'repar', 'respeit',
  'rest', 'retir', 'retorn', 'revel', 'roub', 'salt', 'salv', 'sent', 'separ', 'solt',
  'sonh', 'sopr', 'suport', 'sussurr', 'tent', 'termin', 'tir', 'toc', 'tom', 'torn',
  'trabalh', 'tranc', 'transform', 'trat', 'trein', 'troc', 'us', 'viaj', 'vigi', 'ving',
  'vir', 'visit', 'vo', 'volt',
];

const FREQUENT_ER_IR_SUGGESTION_STEMS: Array<[string, 'er' | 'ir']> = [
  ['acontec', 'er'], ['agradec', 'er'], ['amanhec', 'er'], ['aparec', 'er'], ['aprend', 'er'],
  ['bat', 'er'], ['beb', 'er'], ['ced', 'er'], ['chov', 'er'], ['colh', 'er'],
  ['combat', 'er'], ['com', 'er'], ['compreend', 'er'], ['conhec', 'er'], ['corr', 'er'],
  ['cresc', 'er'], ['debat', 'er'], ['defend', 'er'], ['depend', 'er'], ['desc', 'er'],
  ['descrev', 'er'], ['dev', 'er'], ['devolv', 'er'], ['ench', 'er'], ['entend', 'er'],
  ['envolv', 'er'], ['escolh', 'er'], ['escond', 'er'], ['escrev', 'er'], ['esquec', 'er'],
  ['estend', 'er'], ['mex', 'er'], ['mord', 'er'], ['morr', 'er'], ['mov', 'er'],
  ['nasc', 'er'], ['obedec', 'er'], ['ofend', 'er'], ['oferec', 'er'], ['parec', 'er'],
  ['perceb', 'er'], ['permanec', 'er'], ['pertenc', 'er'], ['prend', 'er'], ['pretend', 'er'],
  ['promet', 'er'], ['proteg', 'er'], ['receb', 'er'], ['reconhec', 'er'], ['remov', 'er'],
  ['rend', 'er'], ['resolv', 'er'], ['respond', 'er'], ['romp', 'er'], ['sofr', 'er'],
  ['sobreviv', 'er'], ['surpreend', 'er'], ['tem', 'er'], ['venc', 'er'], ['vend', 'er'],
  ['viv', 'er'],
  ['abr', 'ir'], ['admit', 'ir'], ['adquir', 'ir'], ['assist', 'ir'], ['assum', 'ir'],
  ['ating', 'ir'], ['conduz', 'ir'], ['cumpr', 'ir'], ['decid', 'ir'], ['defin', 'ir'],
  ['desist', 'ir'], ['dirig', 'ir'], ['discut', 'ir'], ['divid', 'ir'], ['exist', 'ir'],
  ['exig', 'ir'], ['fer', 'ir'], ['fing', 'ir'], ['garant', 'ir'], ['insist', 'ir'],
  ['invad', 'ir'], ['ment', 'ir'], ['nutr', 'ir'], ['part', 'ir'], ['permit', 'ir'],
  ['produz', 'ir'], ['pun', 'ir'], ['reduz', 'ir'], ['reflet', 'ir'], ['repet', 'ir'],
  ['resist', 'ir'], ['reun', 'ir'], ['sacud', 'ir'], ['surg', 'ir'], ['traduz', 'ir'],
  ['transmit', 'ir'], ['un', 'ir'], ['vest', 'ir'],
];

/**
 * Decodificador de lista ordenada com compressão por prefixo (front-coding base-36).
 */
function decodeFrontCoded(encoded: string): string[] {
  if (!encoded) return [];
  const lines = encoded.split('\n');
  const out = new Array<string>(lines.length);
  let prev = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      out[i] = prev;
      continue;
    }
    const code = line.charCodeAt(0);
    const prefixLen = code <= 57 ? code - 48 : code - 55;
    const word = prev.slice(0, prefixLen) + line.slice(1);
    out[i] = word;
    prev = word;
  }
  return out;
}

// Índices léxicos em memória (inicialização preguiçosa única)
let nonVerbWordSet: Set<string> | null = null;
let tier1WordSet: Set<string> | null = null;
let arStemSet: Set<string> | null = null;
let erStemSet: Set<string> | null = null;
let irStemSet: Set<string> | null = null;
let unaccentedIndex: Map<string, string[]> | null = null;
let strippedArStemMap: Map<string, string[]> | null = null;
interface SuggestionBucketEntry {
  word: string;
  stripped: string;
}

let suggestionBuckets: Map<number, SuggestionBucketEntry[]> | null = null;
let suggestionSeenSet: Set<string> | null = null;

function expandFrequentArForms(stem: string): string[] {
  const frontStem = stem.endsWith('c')
    ? `${stem.slice(0, -1)}qu`
    : stem.endsWith('g')
    ? `${stem.slice(0, -1)}gu`
    : stem.endsWith('ç')
    ? `${stem.slice(0, -1)}c`
    : stem;

  return [
    `${stem}o`,
    `${stem}a`,
    `${stem}as`,
    `${stem}amos`,
    `${stem}am`,
    `${stem}ava`,
    `${stem}avam`,
    `${frontStem}ei`,
    `${stem}ou`,
    `${stem}aram`,
    `${stem}ará`,
    `${stem}arão`,
    `${stem}aria`,
    `${stem}ariam`,
    `${frontStem}e`,
    `${frontStem}em`,
    `${stem}ar`,
    `${stem}ando`,
    `${stem}ado`,
    `${stem}ada`,
    `${stem}ados`,
    `${stem}adas`,
  ];
}

function expandFrequentErIrForms(stem: string, conj: 'er' | 'ir'): string[] {
  const backStem = stem.endsWith('c')
    ? `${stem.slice(0, -1)}ç`
    : stem.endsWith('g')
    ? `${stem.slice(0, -1)}j`
    : stem.endsWith('gu')
    ? `${stem.slice(0, -2)}g`
    : stem;

  if (conj === 'er') {
    return [
      `${backStem}o`,
      `${stem}e`,
      `${stem}es`,
      `${stem}emos`,
      `${stem}em`,
      `${stem}ia`,
      `${stem}iam`,
      `${stem}i`,
      `${stem}eu`,
      `${stem}eram`,
      `${stem}erá`,
      `${stem}erão`,
      `${stem}eria`,
      `${backStem}a`,
      `${backStem}am`,
      `${stem}er`,
      `${stem}endo`,
      `${stem}ido`,
      `${stem}ida`,
      `${stem}idos`,
      `${stem}idas`,
    ];
  }

  return [
    `${backStem}o`,
    `${stem}e`,
    `${stem}es`,
    `${stem}imos`,
    `${stem}em`,
    `${stem}ia`,
    `${stem}iam`,
    `${stem}i`,
    `${stem}iu`,
    `${stem}iram`,
    `${stem}irá`,
    `${stem}irão`,
    `${stem}iria`,
    `${backStem}a`,
    `${backStem}am`,
    `${stem}ir`,
    `${stem}indo`,
    `${stem}ido`,
    `${stem}ida`,
    `${stem}idos`,
    `${stem}idas`,
  ];
}

function ensureLexiconInitialized(): void {
  if (nonVerbWordSet && tier1WordSet && arStemSet && erStemSet && irStemSet && unaccentedIndex && suggestionBuckets) {
    return;
  }

  nonVerbWordSet = new Set<string>();
  tier1WordSet = new Set<string>();
  unaccentedIndex = new Map<string, string[]>();
  strippedArStemMap = new Map<string, string[]>();
  suggestionBuckets = new Map<number, SuggestionBucketEntry[]>();
  suggestionSeenSet = new Set<string>();

  const addSuggestionWord = (w: string, preStripped?: string) => {
    if (w.length < 2 || w.length > 15 || suggestionSeenSet!.has(w)) return;
    suggestionSeenSet!.add(w);
    const entry: SuggestionBucketEntry = { word: w, stripped: preStripped ?? stripAccents(w) };
    const bucket = suggestionBuckets!.get(w.length);
    if (bucket) {
      bucket.push(entry);
    } else {
      suggestionBuckets!.set(w.length, [entry]);
    }
  };

  const addValidWord = (raw: string, isTier1 = false, includeInSuggestions = false) => {
    const w = raw.trim().toLowerCase();
    if (!w || w.includes(' ')) return;
    nonVerbWordSet!.add(w);
    const stripped = stripAccents(w);
    if (stripped !== w) {
      const existing = unaccentedIndex!.get(stripped);
      if (existing) {
        if (!existing.includes(w)) existing.push(w);
      } else {
        unaccentedIndex!.set(stripped, [w]);
      }
    }
    if (isTier1) {
      tier1WordSet!.add(w);
      addSuggestionWord(w, stripped);
    } else if (includeInSuggestions) {
      addSuggestionWord(w, stripped);
    }
  };

  // 1. Vocabulário nuclear Tier-1 (cotidiano + literário + verbos irregulares completos)
  for (const token of PT_BR_TIER1_HIGH_FREQ_RAW.split(/\s+/)) {
    if (token) addValidWord(token, true, true);
  }

  // 2. Alvos válidos de PT_BR_DIRECT_CORRECTIONS
  for (const [key, targets] of Object.entries(PT_BR_DIRECT_CORRECTIONS)) {
    if (targets.length === 0) {
      addValidWord(key, true, true);
    } else {
      for (const target of targets) {
        if (!target.includes(' ')) {
          addValidWord(target, true, true);
        }
      }
    }
  }

  // 3. Verbos compostos de pôr, ter e vir + hiatos em -uir/-air
  for (const prefix of POR_COMPOUND_PREFIXES) {
    for (const ending of POR_COMPOUND_ENDINGS) {
      addValidWord(`${prefix}${ending}`, true, true);
    }
  }
  for (const prefix of TER_COMPOUND_PREFIXES) {
    for (const ending of TER_COMPOUND_ENDINGS) {
      addValidWord(`${prefix}${ending}`, true, true);
    }
  }
  for (const prefix of VIR_COMPOUND_PREFIXES) {
    for (const ending of VIR_COMPOUND_ENDINGS) {
      addValidWord(`${prefix}${ending}`, true, true);
    }
  }
  for (const stem of PT_BR_HIATUS_IR_STEMS) {
    for (const ending of HIATUS_IR_ENDINGS) {
      addValidWord(`${stem}${ending}`, false, ending.length <= 4);
    }
  }

  // 4. Radicais verbais regulares do léxico compactado
  const arStems = decodeFrontCoded(PT_BR_AR_VERB_STEMS_FC);
  const erStems = decodeFrontCoded(PT_BR_ER_VERB_STEMS_FC);
  const irStems = decodeFrontCoded(PT_BR_IR_VERB_STEMS_FC);

  arStemSet = new Set(arStems);
  erStemSet = new Set(erStems);
  irStemSet = new Set(irStems);

  for (const stem of arStems) {
    const stripped = stripAccents(stem);
    if (stripped !== stem) {
      const list = strippedArStemMap.get(stripped) || [];
      list.push(stem);
      strippedArStemMap.set(stripped, list);
    }
    if (stem.length <= 8) {
      addSuggestionWord(`${stem}ar`);
    }
  }
  for (const stem of erStems) {
    if (stem.length <= 8) addSuggestionWord(`${stem}er`);
  }
  for (const stem of irStems) {
    if (stem.length <= 8) addSuggestionWord(`${stem}ir`);
  }

  // Expandir flexões cotidianas dos verbos mais frequentes para o Tier-1 e buckets de sugestão
  for (const stem of FREQUENT_AR_SUGGESTION_STEMS) {
    for (const form of expandFrequentArForms(stem)) {
      addValidWord(form, true, true);
    }
  }
  for (const [stem, conj] of FREQUENT_ER_IR_SUGGESTION_STEMS) {
    for (const form of expandFrequentErIrForms(stem, conj)) {
      addValidWord(form, true, true);
    }
  }

  // 5. Paradigmas nominais/adjetivais compactados (210k+ formas validadas no VERO pt-BR)
  for (const stem of decodeFrontCoded(PT_BR_QUAD_NOMINAL_STEMS_FC)) {
    const includeSug = stem.length <= 9;
    addValidWord(`${stem}o`, false, includeSug);
    addValidWord(`${stem}os`, false, includeSug);
    addValidWord(`${stem}a`, false, includeSug);
    addValidWord(`${stem}as`, false, includeSug);
  }

  for (const word of decodeFrontCoded(PT_BR_PAIR_WORDS_FC)) {
    const includeSug = word.length <= 10;
    addValidWord(word, false, includeSug);
    addValidWord(`${word}s`, false, includeSug);
  }

  for (const word of decodeFrontCoded(PT_BR_SINGLE_WORDS_FC)) {
    // Filtra "abraco" espúrio do dicionário bruto (em pt-BR padrão o substantivo/verbo é "abraço")
    if (word === 'abraco' || word === 'abracos') continue;
    addValidWord(word, false, word.length <= 10);
  }
}

/**
 * Verifica se uma palavra corresponde a uma conjugação regular de radical validado (-ar, -er, -ir),
 * respeitando as alternâncias ortográficas do português (c/qu, g/gu, ç/c, c/ç, g/j, gu/g).
 */
function isRegularVerbConjugation(lower: string): boolean {
  ensureLexiconInitialized();
  if (lower.length < 3) return false;

  for (const ending of ALL_SORTED_VERB_ENDINGS) {
    if (lower.length <= ending.length + 1 || !lower.endsWith(ending)) continue;
    const rawStem = lower.slice(0, -ending.length);

    // 1ª conjugação (-ar)
    if (AR_ENDINGS_BACK.has(ending)) {
      if (arStemSet!.has(rawStem)) return true;
    }
    if (AR_ENDINGS_FRONT.has(ending)) {
      if (
        !rawStem.endsWith('c') &&
        !rawStem.endsWith('g') &&
        !rawStem.endsWith('ç') &&
        arStemSet!.has(rawStem)
      ) {
        return true;
      }
      if (rawStem.endsWith('qu') && arStemSet!.has(`${rawStem.slice(0, -2)}c`)) return true;
      if (rawStem.endsWith('gu') && arStemSet!.has(`${rawStem.slice(0, -2)}g`)) return true;
      if (rawStem.endsWith('c') && arStemSet!.has(`${rawStem.slice(0, -1)}ç`)) return true;
    }

    // 2ª conjugação (-er)
    if (ER_ENDINGS_FRONT.has(ending)) {
      if (erStemSet!.has(rawStem)) return true;
    }
    if (ER_ENDINGS_BACK.has(ending)) {
      if (!rawStem.endsWith('c') && !rawStem.endsWith('g') && erStemSet!.has(rawStem)) return true;
      if (rawStem.endsWith('ç') && erStemSet!.has(`${rawStem.slice(0, -1)}c`)) return true;
      if (rawStem.endsWith('j') && erStemSet!.has(`${rawStem.slice(0, -1)}g`)) return true;
    }

    // 3ª conjugação (-ir)
    if (IR_ENDINGS_FRONT.has(ending)) {
      if (irStemSet!.has(rawStem)) return true;
    }
    if (IR_ENDINGS_BACK.has(ending)) {
      if (!rawStem.endsWith('g') && irStemSet!.has(rawStem)) return true;
      if (rawStem.endsWith('j') && irStemSet!.has(`${rawStem.slice(0, -1)}g`)) return true;
      if (rawStem.endsWith('g') && irStemSet!.has(`${rawStem}u`)) return true;
    }
  }

  return false;
}

/**
 * Restaura cedilha ou acento em formas conjugadas cujo radical tenha sido digitado sem diacrítico
 * (ex.: "almocou" -> "almoçou", "comecaram" -> "começaram", "abracou" -> "abraçou").
 */
function findAccentedVerbStemMatches(lower: string): string[] {
  ensureLexiconInitialized();
  const matches: string[] = [];
  if (lower.length < 4 || stripAccents(lower) !== lower) return matches;

  for (const ending of ALL_SORTED_VERB_ENDINGS) {
    if (lower.length <= ending.length + 1 || !lower.endsWith(ending)) continue;
    const rawStem = lower.slice(0, -ending.length);
    if (AR_ENDINGS_BACK.has(ending)) {
      const accentedStems = strippedArStemMap!.get(rawStem);
      if (accentedStems) {
        for (const accStem of accentedStems) {
          const restored = `${accStem}${ending}`;
          if (!matches.includes(restored)) matches.push(restored);
        }
      }
    }
  }
  return matches;
}

/**
 * Distância de Damerau-Levenshtein rápida sem alocação dinâmica na pilha (buffers planos reutilizáveis).
 */
const DL_MAX_WORD_LEN = 64;
const dlRow0 = new Uint16Array(DL_MAX_WORD_LEN);
const dlRow1 = new Uint16Array(DL_MAX_WORD_LEN);
const dlRow2 = new Uint16Array(DL_MAX_WORD_LEN);

export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  if (lenB + 1 >= DL_MAX_WORD_LEN || lenA + 1 >= DL_MAX_WORD_LEN) {
    // Fallback seguro para strings longas
    const dp: number[][] = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0));
    for (let i = 0; i <= lenA; i++) dp[i][0] = i;
    for (let j = 0; j <= lenB; j++) dp[0][j] = j;
    for (let i = 1; i <= lenA; i++) {
      let rowMin = maxDist + 1;
      for (let j = 1; j <= lenB; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, dp[i - 2][j - 2] + 1);
        }
        dp[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
    }
    return dp[lenA][lenB];
  }

  let prevPrev = dlRow0;
  let prev = dlRow1;
  let curr = dlRow2;

  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = maxDist + 1;
    const chA = a.charCodeAt(i - 1);

    for (let j = 1; j <= lenB; j++) {
      const chB = b.charCodeAt(j - 1);
      const cost = chA === chB ? 0 : 1;
      let val = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      if (ins < val) val = ins;
      const sub = prev[j - 1] + cost;
      if (sub < val) val = sub;

      if (i > 1 && j > 1 && chA === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === chB) {
        const trans = prevPrev[j - 2] + 1;
        if (trans < val) val = trans;
      }

      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lenB];
}

/**
 * Mapa de teclas adjacentes no layout QWERTY utilizado em português.
 */
const KEYBOARD_NEIGHBORS: Record<string, string> = {
  q: 'wa',
  w: 'qase',
  e: 'wsdr',
  r: 'edft',
  t: 'rfgy',
  y: 'tghu',
  u: 'yhji',
  i: 'ujko',
  o: 'iklp',
  p: 'olç',
  a: 'qwsz',
  s: 'awedxz',
  d: 'serfcx',
  f: 'drtgvc',
  g: 'ftyhbv',
  h: 'gyujnb',
  j: 'huikmn',
  k: 'jiolm',
  l: 'kopç',
  ç: 'lp',
  z: 'asx',
  x: 'zsdc',
  c: 'xdfv',
  v: 'cfgb',
  b: 'vghn',
  n: 'bhjm',
  m: 'njk',
};

function hasKeyboardAdjacentSubstitution(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diffs = 0;
  let adj = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      diffs++;
      if (diffs > 1) return false;
      const neighbors = KEYBOARD_NEIGHBORS[a[i]];
      if (neighbors && neighbors.includes(b[i])) {
        adj = true;
      }
    }
  }
  return diffs === 1 && adj;
}

function hasAdjacentTransposition(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 3) return false;
  for (let i = 0; i < a.length - 1; i++) {
    if (a[i] !== b[i]) {
      return (
        a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2)
      );
    }
  }
  return false;
}

function phoneticSkeleton(word: string): string {
  return stripAccents(word.toLowerCase())
    .replace(/^h/, '')
    .replace(/ch/g, 'x')
    .replace(/ss|sc|sç|xc|z/g, 's')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/qu(?=[ei])/g, 'k')
    .replace(/gu(?=[ei])/g, 'g')
    .replace(/j(?=[ei])/g, 'g')
    .replace(/n(?=[pb])/g, 'm')
    .replace(/l$/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

/**
 * Verifica se uma palavra é reconhecida pelo léxico ou pela morfologia produtiva do português.
 */
export function isKnownPortugueseWord(word: string): boolean {
  ensureLexiconInitialized();
  const lower = word.trim().toLowerCase();
  if (!lower) return false;
  if (lower.length === 1) return /^[aeoàéó]$/.test(lower);
  return isKnownOrMorphologicallyValid(lower);
}

function isKnownBaseWord(lower: string): boolean {
  if (nonVerbWordSet!.has(lower)) return true;
  if (VERB_AMBIGUOUS_ENCIA_ANCIA.has(lower)) return true;
  if (isRegularVerbConjugation(lower)) return true;
  return false;
}

function isKnownOrMorphologicallyValid(lower: string): boolean {
  ensureLexiconInitialized();
  if (isKnownBaseWord(lower)) return true;

  // Plurais regulares de palavras conhecidas do léxico (-ns, -ais, -éis, -óis, -uis, -ões, -ães, -es, -s)
  if (lower.endsWith('s') && lower.length >= 4) {
    if (lower.endsWith('ns') && isKnownBaseWord(`${lower.slice(0, -2)}m`)) return true;
    if (lower.endsWith('ais') && isKnownBaseWord(`${lower.slice(0, -3)}al`)) return true;
    if (lower.endsWith('éis') && isKnownBaseWord(`${lower.slice(0, -3)}el`)) return true;
    if (lower.endsWith('eis') && isKnownBaseWord(`${lower.slice(0, -3)}el`)) {
      // Apenas se a base for oxítona/paroxítona compatível; oxítonas em -el fazem -éis (papel -> papéis)
      // Verificado via nonVerbWordSet na maioria absoluta dos casos
    }
    if (lower.endsWith('óis') && isKnownBaseWord(`${lower.slice(0, -3)}ol`)) return true;
    if (lower.endsWith('uis') && isKnownBaseWord(`${lower.slice(0, -3)}ul`)) return true;
    if (lower.endsWith('ões') && isKnownBaseWord(`${lower.slice(0, -3)}ão`)) return true;
    if (lower.endsWith('ães') && isKnownBaseWord(`${lower.slice(0, -3)}ão`)) return true;
    if (lower.endsWith('res') && isKnownBaseWord(lower.slice(0, -2))) return true;
    if (lower.endsWith('zes') && isKnownBaseWord(lower.slice(0, -2))) return true;
    if (!/[mrzão]$/.test(lower.slice(0, -1)) && isKnownBaseWord(lower.slice(0, -1))) return true;
  }

  // Advérbios produtivos em -mente derivados de adjetivos conhecidos
  if (lower.endsWith('mente') && lower.length >= 7) {
    const adjStem = lower.slice(0, -5);
    if (
      isKnownBaseWord(adjStem) ||
      (adjStem.endsWith('a') && isKnownBaseWord(`${adjStem.slice(0, -1)}o`))
    ) {
      return true;
    }
  }

  // Diminutivos regulares (-inho/-inha, -zinho/-zinha) sobre bases reais do léxico
  if (/(inh|zinh)(o|a|os|as)$/.test(lower) && lower.length >= 6) {
    if (/zinh(o|a|os|as)$/.test(lower)) {
      const base = stripAccents(lower.replace(/zinh(o|a|os|as)$/, ''));
      if (isKnownBaseWord(base) || unaccentedIndex!.has(base)) return true;
    } else {
      const base = lower.replace(/inh(o|a|os|as)$/, '');
      const restoredQu = base.endsWith('qu') ? `${base.slice(0, -2)}c` : base;
      const restoredGu = base.endsWith('gu') ? `${base.slice(0, -2)}g` : restoredQu;
      if (
        isKnownBaseWord(`${restoredGu}o`) ||
        isKnownBaseWord(`${restoredGu}a`) ||
        isKnownBaseWord(`${restoredGu}e`) ||
        isKnownBaseWord(restoredGu)
      ) {
        return true;
      }
    }
  }

  // Superlativos absolutos sintéticos (-íssimo/-íssima, -érrimo/-érrima)
  if (/(íssim|érrim|ílim)(o|a|os|as)$/.test(lower) && lower.length >= 7) {
    return true;
  }

  // Ênclise, mesóclise e palavras compostas por hífen (ex.: ergueu-se, fazê-lo, guarda-chuva, recém-chegado)
  if (lower.includes('-')) {
    const parts = lower.split('-');
    if (parts.length === 2) {
      const [left, right] = parts;
      if (ENCLITIC_PRONOUNS.has(right) && left.length >= 2) {
        if (isKnownOrMorphologicallyValid(left)) return true;
        // Formas oxítonas antes de -lo/-la/-los/-las (ex.: fazê-lo, amá-la, descobri-lo, pô-lo, trazê-lo)
        if (/^[l][oa]s?$/.test(right)) {
          const restoredAr = left.replace(/á$/, 'ar');
          const restoredEr = left.replace(/ê$/, 'er');
          const restoredOr = left.replace(/ô$/, 'or');
          if (
            (restoredAr !== left && isKnownOrMorphologicallyValid(restoredAr)) ||
            (restoredEr !== left && isKnownOrMorphologicallyValid(restoredEr)) ||
            (restoredOr !== left && isKnownOrMorphologicallyValid(restoredOr)) ||
            isKnownOrMorphologicallyValid(`${left}r`) ||
            isKnownOrMorphologicallyValid(`${left}s`) ||
            isKnownOrMorphologicallyValid(`${left}z`)
          ) {
            return true;
          }
        }
        // Formas nasais antes de -no/-na (ex.: fizeram-no, dão-no, põe-no)
        if (/^[n][oa]s?$/.test(right) && isKnownOrMorphologicallyValid(left)) {
          return true;
        }
      }
      if (VALID_COMPOUND_PREFIXES.has(left) && isKnownOrMorphologicallyValid(right)) {
        return true;
      }
      if (isKnownOrMorphologicallyValid(left) && isKnownOrMorphologicallyValid(right)) {
        return true;
      }
    } else if (parts.length === 3) {
      const [p1, p2, p3] = parts;
      // Mesóclise (ex.: dir-se-ia, falar-lhe-ei) ou composto triplo (ex.: pôr-do-sol, dia-a-dia)
      if (ENCLITIC_PRONOUNS.has(p2) && /^(ei|ás|á|emos|ão|ia|ias|íamos|iam)$/.test(p3)) {
        if (isKnownOrMorphologicallyValid(`${p1}r`) || isKnownOrMorphologicallyValid(p1)) return true;
      }
      if (
        isKnownOrMorphologicallyValid(p1) &&
        (p2 === 'de' || p2 === 'da' || p2 === 'do' || p2 === 'a' || isKnownOrMorphologicallyValid(p2)) &&
        isKnownOrMorphologicallyValid(p3)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Detecta violações explícitas das regras ortográficas do português brasileiro.
 */
function hasOrthographicViolation(lower: string): boolean {
  // 1. Três letras idênticas seguidas (ex.: guerrra, passsado)
  if (/(.)\1\1/u.test(lower)) return true;
  // 2. 'n' antes de 'p' ou 'b' (ex.: tanbem, inperio, tenpo)
  if (/n[pb]/.test(lower)) return true;
  // 3. 'ç' antes de 'e', 'i' ou no início da palavra (ex.: voçê, começei)
  if (/^ç|ç[eiéêí]/.test(lower)) return true;
  // 4. Palavras de 3+ letras sem nenhuma vogal portuguesa
  if (lower.length >= 3 && !/[aeiouáéíóúâêôãõàü]/i.test(lower)) return true;
  // 5. Encontros consonantais impossíveis em palavras nativas do português
  if (/(vv|kk|ww|yy|zz|jj|hh|qq|çç|dt|bt|pk|kz|xj|zx|vq|kv|th|ph|kh|gh|sh|wh)/i.test(lower)) return true;
  // 6. Terminações nominais/adjetivais e verbais que exigem acentuação gráfica em pt-BR
  if (
    lower.length >= 4 &&
    /(cao|coes|sao|soes|xao|xoes|avel|aveis|ivel|iveis|issimo|issima|issimos|issimas|logico|logica|logicos|logicas|grafico|grafica|cratico|cratica|avamos|ariamos|eriamos|iriamos|assemos|essemos|issemos|arao|erao|irao)$/.test(
      lower
    )
  ) {
    return true;
  }
  // 7. Substantivos terminados em -ajem / -ajens (grafa-se -agem / -agens, exceto verbo 'viajem')
  if (lower !== 'viajem' && /(ajem|ajens)$/.test(lower)) {
    return true;
  }
  return false;
}

/**
 * Aplica regras determinísticas de restauração de acentos e ortografia.
 */
function generateRuleBasedSuggestions(lower: string): string[] {
  const results: string[] = [];
  const pushIfValidOrPlausible = (candidate: string, requireKnown = false) => {
    if (!candidate || candidate === lower || results.includes(candidate)) return;
    if (!requireKnown || isKnownOrMorphologicallyValid(candidate)) {
      results.push(candidate);
    }
  };

  if (/n([pb])/.test(lower)) {
    const fixed = lower.replace(/n([pb])/g, 'm$1');
    if (PT_BR_DIRECT_CORRECTIONS[fixed]?.length) {
      PT_BR_DIRECT_CORRECTIONS[fixed].forEach((c) => pushIfValidOrPlausible(c));
    }
    pushIfValidOrPlausible(fixed, true);
  }

  if (/ç([eiéêí])/.test(lower)) {
    const fixed = lower.replace(/ç([eiéêí])/g, 'c$1');
    if (PT_BR_DIRECT_CORRECTIONS[fixed]?.length) {
      PT_BR_DIRECT_CORRECTIONS[fixed].forEach((c) => pushIfValidOrPlausible(c));
    }
    pushIfValidOrPlausible(fixed, true);
  }

  if (/(.)\1\1/u.test(lower)) {
    const doubleFixed = lower.replace(/(.)\1\1+/gu, '$1$1');
    const singleFixed = lower.replace(/(.)\1\1+/gu, '$1');
    pushIfValidOrPlausible(singleFixed, true);
    pushIfValidOrPlausible(doubleFixed, true);
  }

  // Restauração de cedilha/acento em radicais verbais conjugados (ex.: almocou -> almoçou)
  for (const verbMatch of findAccentedVerbStemMatches(lower)) {
    pushIfValidOrPlausible(verbMatch);
  }

  // Terminações produtivas sem acento
  const suffixReplacements: Array<[string, string]> = [
    ['cao', 'ção'],
    ['coes', 'ções'],
    ['sao', 'são'],
    ['soes', 'sões'],
    ['xao', 'xão'],
    ['xoes', 'xões'],
    ['avel', 'ável'],
    ['aveis', 'áveis'],
    ['ivel', 'ível'],
    ['iveis', 'íveis'],
    ['issimo', 'íssimo'],
    ['issima', 'íssima'],
    ['issimos', 'íssimos'],
    ['issimas', 'íssimas'],
    ['logico', 'lógico'],
    ['logica', 'lógica'],
    ['grafico', 'gráfico'],
    ['grafica', 'gráfica'],
    ['cratico', 'crático'],
    ['cratica', 'crática'],
    ['avamos', 'ávamos'],
    ['ariamos', 'aríamos'],
    ['eriamos', 'eríamos'],
    ['iriamos', 'iríamos'],
    ['assemos', 'ássemos'],
    ['essemos', 'êssemos'],
    ['issemos', 'íssemos'],
    ['arao', 'arão'],
    ['erao', 'erão'],
    ['irao', 'irão'],
  ];

  for (const [rawSuffix, fixedSuffix] of suffixReplacements) {
    if (lower.endsWith(rawSuffix) && lower.length > rawSuffix.length + 1) {
      pushIfValidOrPlausible(`${lower.slice(0, -rawSuffix.length)}${fixedSuffix}`, true);
    }
  }

  if (lower.endsWith('encia') && lower.length >= 6 && !VERB_AMBIGUOUS_ENCIA_ANCIA.has(lower)) {
    pushIfValidOrPlausible(`${lower.slice(0, -5)}ência`, true);
  } else if (lower.endsWith('encias') && lower.length >= 7) {
    pushIfValidOrPlausible(`${lower.slice(0, -6)}ências`, true);
  } else if (lower.endsWith('ancia') && lower.length >= 6 && !VERB_AMBIGUOUS_ENCIA_ANCIA.has(lower)) {
    pushIfValidOrPlausible(`${lower.slice(0, -5)}ância`, true);
  } else if (lower.endsWith('ancias') && lower.length >= 7) {
    pushIfValidOrPlausible(`${lower.slice(0, -6)}âncias`, true);
  } else if (lower.endsWith('ajem') && lower !== 'viajem') {
    pushIfValidOrPlausible(`${lower.slice(0, -4)}agem`, true);
  } else if (lower.endsWith('ajens')) {
    pushIfValidOrPlausible(`${lower.slice(0, -5)}agens`, true);
  }

  return results;
}

// ============================================================================
// MODELO MORFOSSINTÁTICO DE CONTEXTO PARA RANQUEAMENTO DE SUGESTÕES
// ============================================================================

const FEM_SG_DETERMINERS = new Set([
  'a', 'à', 'uma', 'esta', 'essa', 'aquela', 'àquela',
  'minha', 'tua', 'sua', 'nossa', 'vossa',
  'da', 'na', 'pela', 'duma', 'numa',
  'toda', 'outra', 'certa', 'nenhuma', 'alguma', 'muita', 'pouca', 'tanta', 'quanta',
  'primeira', 'segunda', 'terceira', 'última', 'única', 'própria', 'mesma', 'cada',
]);

const MASC_SG_DETERMINERS = new Set([
  'o', 'ao', 'um', 'este', 'esse', 'aquele', 'àquele',
  'meu', 'teu', 'seu', 'nosso', 'vosso',
  'do', 'no', 'pelo', 'dum', 'num',
  'todo', 'outro', 'certo', 'nenhum', 'algum', 'muito', 'pouco', 'tanto', 'quanto',
  'primeiro', 'segundo', 'terceiro', 'último', 'único', 'próprio', 'mesmo',
]);

const FEM_PL_DETERMINERS = new Set([
  'as', 'às', 'umas', 'estas', 'essas', 'aquelas', 'àquelas',
  'minhas', 'tuas', 'suas', 'nossas', 'vossas',
  'das', 'nas', 'pelas', 'dumas', 'numas',
  'todas', 'outras', 'certas', 'nenhumas', 'algumas', 'muitas', 'poucas', 'tantas', 'quantas',
  'duas', 'ambas', 'várias', 'diversas', 'primeiras', 'últimas',
]);

const MASC_PL_DETERMINERS = new Set([
  'os', 'aos', 'uns', 'estes', 'esses', 'aqueles', 'àqueles',
  'meus', 'teus', 'seus', 'nossos', 'vossos',
  'dos', 'nos', 'pelos', 'duns', 'nuns',
  'todos', 'outros', 'certos', 'nenhuns', 'alguns', 'muitos', 'poucos', 'tantos', 'quantos',
  'dois', 'ambos', 'vários', 'diversos', 'primeiros', 'últimos',
]);

const TRANSPARENT_PRE_VERB_ADVERBS = new Set([
  'não', 'nao', 'nunca', 'jamais', 'já', 'ja', 'ainda', 'sempre', 'também', 'tambem',
  'só', 'so', 'apenas', 'quase', 'bem', 'mal', 'me', 'te', 'se', 'lhe', 'lhes', 'nos',
]);

const SUBJECT_3SG = new Set([
  'ele', 'ela', 'você', 'voce', 'alguém', 'alguem', 'ninguém', 'ninguem',
  'isso', 'isto', 'aquilo', 'tudo', 'nada', 'quem',
]);

const SUBJECT_3PL = new Set(['eles', 'elas', 'vocês', 'voces']);

const INFINITIVE_GOVERNORS = new Set([
  'vou', 'vais', 'vai', 'vamos', 'vão', 'ia', 'iam', 'irei', 'irá', 'irão',
  'posso', 'pode', 'podem', 'podia', 'podiam', 'pôde', 'puderam', 'poderia',
  'devo', 'deve', 'devem', 'devia', 'deviam', 'deveria',
  'quero', 'quer', 'querem', 'queria', 'queriam', 'quis', 'quiseram',
  'preciso', 'precisa', 'precisam', 'precisava',
  'consigo', 'consegue', 'conseguem', 'conseguiu',
  'costumo', 'costuma', 'costumam', 'costumava',
  'tentei', 'tentou', 'tentaram', 'decidi', 'decidiu',
  'para', 'sem', 'ao', 'até', 'após',
]);

const PARTICIPLE_AUXILIARIES = new Set([
  'tenho', 'tens', 'tem', 'temos', 'têm', 'tinha', 'tinham', 'tive', 'teve', 'tiveram', 'teria', 'teriam',
  'havia', 'haviam', 'houve', 'houveram', 'terá', 'terão',
]);

const GERUND_AUXILIARIES = new Set([
  'estou', 'está', 'estamos', 'estão', 'estava', 'estavam', 'esteve', 'estiveram',
  'continua', 'continuam', 'continuava', 'permanece', 'permanecia', 'anda', 'andava', 'ficou', 'vivia',
]);

const DE_REGIMENT_WORDS = new Set([
  'medo', 'capaz', 'capazes', 'perto', 'longe', 'antes', 'depois', 'apesar', 'através', 'diante', 'cheio', 'cheia',
  'digno', 'digna', 'orgulho', 'certeza', 'falta', 'fome', 'sede', 'saudade',
]);

function governsDePreposition(cand: string): boolean {
  if (DE_REGIMENT_WORDS.has(cand)) return true;
  return /^(gost|precis|lembr|duvid|cuid|depend|trat)(o|a|as|e|es|amos|emos|am|em|ava|avam|ia|iam|ei|ou|eu|aram|eram|ar|er|ado|ada|ido|ida|ando|endo|ará|arão|aria|ariam)$/.test(
    cand
  );
}

const MASC_COMMON_A_NOUNS = new Set([
  'dia', 'mapa', 'planeta', 'sistema', 'problema', 'tema', 'clima', 'poema', 'drama', 'idioma',
  'fantasma', 'enigma', 'dogma', 'dilema', 'esquema', 'sintoma', 'trauma', 'carisma', 'prisma',
  'cometa', 'profeta', 'poeta', 'pirata', 'monarca', 'patriarca', 'guia', 'guarda', 'colega',
  'sofá', 'chá', 'guaraná', 'maracujá', 'alvará', 'crachá', 'pijama', 'panorama', 'programa', 'cinema',
]);

function looksFeminineSingularWord(w: string): boolean {
  if (w.endsWith('s')) return false;
  if (MASC_COMMON_A_NOUNS.has(w) || /(ista|arca|cida|nauta|crata)$/.test(w)) return false;
  return (
    w.endsWith('a') ||
    w.endsWith('ã') ||
    /(ção|são|xão|dade|gem|ice|ez|eza)$/.test(w) ||
    w === 'mão' ||
    w === 'flor' ||
    w === 'noite' ||
    w === 'cidade' ||
    w === 'luz' ||
    w === 'voz' ||
    w === 'paz' ||
    w === 'vez' ||
    w === 'árvore' ||
    w === 'arte' ||
    w === 'parte' ||
    w === 'morte' ||
    w === 'sorte' ||
    w === 'fome' ||
    w === 'sede' ||
    w === 'fé' ||
    w === 'lei' ||
    w === 'cor' ||
    w === 'dor' ||
    w === 'ponte' ||
    w === 'fonte' ||
    w === 'mente' ||
    w === 'gente'
  );
}

function looksMasculineSingularWord(w: string): boolean {
  if (w.endsWith('s')) return false;
  if (MASC_COMMON_A_NOUNS.has(w)) return true;
  if (looksFeminineSingularWord(w)) return false;
  return (
    w.endsWith('o') ||
    w.endsWith('or') ||
    w.endsWith('eiro') ||
    w.endsWith('ês') ||
    w.endsWith('im') ||
    w.endsWith('om') ||
    w.endsWith('um') ||
    w.endsWith('el') ||
    w.endsWith('ol') ||
    w.endsWith('ul') ||
    w.endsWith('al') ||
    w.endsWith('ão')
  );
}

/**
 * Calcula ajuste de custo contextual (valores negativos favorecem o candidato; positivos penalizam).
 */
function computeContextualAdjustment(cand: string, context?: WordSentenceContext): number {
  if (!context) return 0;

  let adj = 0;
  const p1 = context.prev1?.toLowerCase();
  const p2 = context.prev2?.toLowerCase();
  const n1 = context.next1?.toLowerCase();

  const effectiveSubject =
    p1 && TRANSPARENT_PRE_VERB_ADVERBS.has(p1) && p2 ? p2 : p1;

  // 1. Concordância com determinante precedente (artigo, demonstrativo, possessivo, contração, numeral)
  if (p1) {
    if (FEM_SG_DETERMINERS.has(p1)) {
      if (looksFeminineSingularWord(cand)) adj -= 0.88;
      else if (cand.endsWith('o') || cand.endsWith('os') || cand.endsWith('as')) adj += 0.65;
    } else if (MASC_SG_DETERMINERS.has(p1)) {
      if (looksMasculineSingularWord(cand)) adj -= 0.88;
      else if ((cand.endsWith('a') && !MASC_COMMON_A_NOUNS.has(cand)) || cand.endsWith('os') || cand.endsWith('as')) {
        adj += 0.65;
      }
    } else if (FEM_PL_DETERMINERS.has(p1)) {
      if (cand.endsWith('as') || /(ções|sões|dades|gens|zes|res)$/.test(cand)) adj -= 0.95;
      else if (!cand.endsWith('s') || cand.endsWith('os')) adj += 0.68;
    } else if (MASC_PL_DETERMINERS.has(p1)) {
      if (cand.endsWith('os') || /(ores|eiros|eses|ões|ães|ais|éis|ns)$/.test(cand)) adj -= 0.95;
      else if (!cand.endsWith('s') || cand.endsWith('as')) adj += 0.68;
    }
  }

  // 2. Concordância sujeito -> verbo (pessoa e número)
  if (effectiveSubject === 'eu') {
    if (
      cand.endsWith('o') ||
      cand.endsWith('ei') ||
      cand.endsWith('ava') ||
      cand.endsWith('ia') ||
      ['sou', 'estou', 'vou', 'tenho', 'posso', 'quero', 'sei', 'vi', 'fui', 'fiz', 'disse', 'trouxe', 'pude'].includes(
        cand
      )
    ) {
      adj -= 0.92;
    } else if (
      cand.endsWith('am') ||
      cand.endsWith('em') ||
      cand.endsWith('mos') ||
      (cand.endsWith('a') && nonVerbWordSet!.has(`${cand.slice(0, -1)}o`) && isRegularVerbConjugation(cand))
    ) {
      adj += 0.58;
    }
  } else if (effectiveSubject && SUBJECT_3SG.has(effectiveSubject)) {
    const isVerb3sg =
      isRegularVerbConjugation(cand) &&
      (cand.endsWith('a') ||
        cand.endsWith('e') ||
        cand.endsWith('ou') ||
        cand.endsWith('eu') ||
        cand.endsWith('iu') ||
        cand.endsWith('ava') ||
        cand.endsWith('ia') ||
        cand.endsWith('ará') ||
        cand.endsWith('erá') ||
        cand.endsWith('irá'));
    if (
      isVerb3sg ||
      ['é', 'está', 'vai', 'tem', 'pode', 'pôde', 'quer', 'sabe', 'soube', 'fez', 'foi', 'disse', 'veio', 'viu', 'trouxe', 'ouve'].includes(
        cand
      )
    ) {
      adj -= 0.92;
    } else if (cand.endsWith('o') && isRegularVerbConjugation(cand)) {
      adj += 0.62;
    } else if (cand.endsWith('am') || cand.endsWith('mos')) {
      adj += 0.60;
    }
  } else if (effectiveSubject === 'nós' || effectiveSubject === 'nos') {
    if (cand.endsWith('mos') || ['somos', 'fomos', 'estamos', 'vamos', 'temos', 'vimos', 'viemos'].includes(cand)) {
      adj -= 1.05;
    }
  } else if (effectiveSubject && SUBJECT_3PL.has(effectiveSubject)) {
    if (
      cand.endsWith('am') ||
      cand.endsWith('em') ||
      cand.endsWith('ão') ||
      ['são', 'estão', 'vão', 'têm', 'vêm', 'foram', 'fizeram', 'disseram', 'puderam', 'trouxeram', 'souberam'].includes(
        cand
      )
    ) {
      adj -= 0.95;
    } else if ((cand.endsWith('o') || cand.endsWith('a') || cand.endsWith('e')) && isRegularVerbConjugation(cand)) {
      adj += 0.55;
    }
  }

  // 3. Regência de verbo auxiliar / modal / preposição sobre forma nominal do verbo (infinitivo, particípio, gerúndio)
  if (p1) {
    if (INFINITIVE_GOVERNORS.has(p1)) {
      if (/(ar|er|ir|or|ôr)$/.test(cand) && (isRegularVerbConjugation(cand) || nonVerbWordSet!.has(cand))) {
        adj -= 0.95;
      }
    } else if (PARTICIPLE_AUXILIARIES.has(p1)) {
      if (
        /(ado|ido)$/.test(cand) ||
        ['feito', 'dito', 'visto', 'posto', 'escrito', 'aberto', 'coberto', 'vindo', 'sido', 'estado', 'tido', 'gasto', 'pago', 'ganho'].includes(
          cand
        )
      ) {
        adj -= 0.95;
        if (cand === 'gastado' || cand === 'pagado' || cand === 'ganhado') {
          adj += 0.25;
        }
      }
    } else if (GERUND_AUXILIARIES.has(p1)) {
      if (/(ando|endo|indo|pondo)$/.test(cand)) {
        adj -= 0.85;
      }
    }
  }

  // 4. Contexto à direita (palavra seguinte): determinante antes de substantivo ou regência preposicional ("+ de")
  if (n1) {
    if (['de', 'da', 'do', 'das', 'dos', 'disso', 'disto', 'dela', 'dele', 'delas', 'deles'].includes(n1)) {
      if (governsDePreposition(cand)) {
        adj -= 0.42;
      }
    }

    // Se a palavra alvo for um determinante/modificador antes de um substantivo claro
    if (looksFeminineSingularWord(n1) && isKnownPortugueseWord(n1)) {
      if (FEM_SG_DETERMINERS.has(cand)) adj -= 0.88;
      else if (MASC_SG_DETERMINERS.has(cand) || FEM_PL_DETERMINERS.has(cand) || MASC_PL_DETERMINERS.has(cand)) {
        adj += 0.55;
      }
    } else if (looksMasculineSingularWord(n1) && isKnownPortugueseWord(n1)) {
      if (MASC_SG_DETERMINERS.has(cand)) adj -= 0.88;
      else if (FEM_SG_DETERMINERS.has(cand) || FEM_PL_DETERMINERS.has(cand) || MASC_PL_DETERMINERS.has(cand)) {
        adj += 0.55;
      }
    } else if (n1.endsWith('as') && isKnownPortugueseWord(n1)) {
      if (FEM_PL_DETERMINERS.has(cand)) adj -= 0.88;
      else if (FEM_SG_DETERMINERS.has(cand) || MASC_SG_DETERMINERS.has(cand)) adj += 0.55;
    } else if (n1.endsWith('os') && isKnownPortugueseWord(n1)) {
      if (MASC_PL_DETERMINERS.has(cand)) adj -= 0.88;
      else if (FEM_SG_DETERMINERS.has(cand) || MASC_SG_DETERMINERS.has(cand)) adj += 0.55;
    }
  }

  return adj;
}

/**
 * Busca sugestões ranqueadas combinando equivalência diacrítica, regras ortográficas,
 * distância de Damerau-Levenshtein ponderada (teclado + fonética) e contexto sintático da frase.
 */
export function getRankedPortugueseSuggestions(
  originalWord: string,
  maxSuggestions = 5,
  context?: WordSentenceContext
): string[] {
  ensureLexiconInitialized();
  const lower = originalWord.trim().toLowerCase();
  if (!lower) return [];

  const stripped = stripAccents(lower);
  const inputPhonetic = phoneticSkeleton(lower);
  const candidateScores = new Map<string, number>();

  const considerCandidate = (candLower: string, baseScore: number) => {
    if (!candLower || candLower === lower) return;
    const contextAdj = candLower.includes(' ') ? 0 : computeContextualAdjustment(candLower, context);
    const tierBonus = tier1WordSet!.has(candLower) ? -0.32 : 0;
    const finalScore = baseScore + tierBonus + contextAdj;
    const prev = candidateScores.get(candLower);
    if (prev === undefined || finalScore < prev) {
      candidateScores.set(candLower, finalScore);
    }
  };

  // 1. Correção direta mapeada (altíssima confiança)
  const direct = PT_BR_DIRECT_CORRECTIONS[lower];
  if (direct && direct.length > 0) {
    direct.forEach((target, idx) => considerCandidate(target, -1.2 + idx * 0.15));
  }

  // 2. Regras ortográficas produtivas (-ção, -ável, m antes de p/b, radicais com ç/acento)
  for (const ruleBased of generateRuleBasedSuggestions(lower)) {
    considerCandidate(ruleBased, -0.95);
  }

  // 3. Índice de palavras com exatamente a mesma base sem acento
  const accentMatches = unaccentedIndex!.get(stripped);
  if (accentMatches) {
    for (const m of accentMatches) {
      if (m !== lower) considerCandidate(m, -0.90);
    }
  }

  // 4. Busca ponderada por Damerau-Levenshtein <= 2 nos buckets de sugestão
  const maxDist = lower.length <= 4 ? 1 : 2;
  const s0 = stripped[0];
  const s1 = stripped[1];

  for (let len = Math.max(2, lower.length - maxDist); len <= lower.length + maxDist; len++) {
    const bucket = suggestionBuckets!.get(len);
    if (!bucket) continue;

    for (let i = 0; i < bucket.length; i++) {
      const item = bucket[i];
      const entry = item.word;
      if (entry === lower) continue;

      const strippedEntry = item.stripped;
      const e0 = strippedEntry[0];
      const e1 = strippedEntry[1];

      // Filtro rápido: preserva candidatos com mesma 1ª/2ª letra, transposição inicial ou vizinhança inicial
      if (
        e0 !== s0 &&
        e0 !== s1 &&
        e1 !== s0 &&
        !(KEYBOARD_NEIGHBORS[s0]?.includes(e0)) &&
        !((s0 === 'h' || e0 === 'h') && (e0 === s1 || s0 === e1)) &&
        !((s0 === 'c' && e0 === 's') || (s0 === 's' && e0 === 'c') || (s0 === 'g' && e0 === 'j') || (s0 === 'j' && e0 === 'g') || (s0 === 'x' && e0 === 'c') || (s0 === 'c' && e0 === 'x'))
      ) {
        continue;
      }

      const dist = damerauLevenshtein(stripped, strippedEntry, maxDist);
      if (dist <= maxDist) {
        let editCost = dist;
        if (dist === 1) {
          if (hasKeyboardAdjacentSubstitution(stripped, strippedEntry)) {
            editCost -= 0.28;
          } else if (hasAdjacentTransposition(stripped, strippedEntry)) {
            editCost -= 0.22;
          }
        }
        if (phoneticSkeleton(entry) === inputPhonetic) {
          editCost -= 0.30;
        }
        if (e0 === s0) {
          editCost -= 0.18;
        }
        if (entry.length === lower.length) {
          editCost -= 0.08;
        }

        considerCandidate(entry, editCost);
      }
    }
  }

  const ranked = Array.from(candidateScores.entries())
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'pt-BR'))
    .map(([word]) => matchWordCase(originalWord, word))
    .filter((formatted, idx, arr) => formatted !== originalWord && arr.indexOf(formatted) === idx);

  return ranked.slice(0, maxSuggestions);
}

/**
 * Verifica se o contexto sintático torna legítima uma forma sem acento que isoladamente seria erro
 * (ex.: "eu numero os itens" -> verbo numerar; "condenado à forca" -> substantivo forca).
 */
function isContextuallyValidDirectException(lower: string, context?: WordSentenceContext): boolean {
  if (!context) return false;
  const p1 = context.prev1?.toLowerCase();
  const p2 = context.prev2?.toLowerCase();

  // "eu numero", "eu exercito", "eu dialogo", "eu capitulo", "eu nao numero"
  if (FIRST_PERSON_VERB_EXCEPTIONS.has(lower)) {
    if (p1 === 'eu' || (p2 === 'eu' && p1 && TRANSPARENT_PRE_VERB_ADVERBS.has(p1))) {
      return true;
    }
  }

  // "na forca", "à forca", "da forca" no sentido literal de patíbulo
  if (lower === 'forca' || lower === 'forcas') {
    if (
      (p1 === 'à' || p1 === 'na') &&
      p2 &&
      ['condenado', 'condenada', 'condenados', 'levado', 'levada', 'pendurado', 'pendurada', 'morreu', 'subiu', 'enforcado'].includes(
        p2
      )
    ) {
      return true;
    }
    if (p1 === 'da' && p2 && ['corda', 'nó', 'laço', 'patíbulo'].includes(p2)) {
      return true;
    }
  }

  return false;
}

/**
 * Avalia se uma palavra está correta em pt-BR (considerando o contexto opcional da frase)
 * ou se deve receber marcação ortográfica com sugestões contextualmente ranqueadas.
 */
export function evaluatePortugueseWord(
  word: string,
  context?: WordSentenceContext
): LexicalCheckResult {
  ensureLexiconInitialized();
  const trimmed = word.trim();
  if (trimmed.length <= 1) {
    return { valid: true, suggestions: [] };
  }

  const lower = trimmed.toLowerCase();

  // 1. Verifica mapa explícito de acentos obrigatórios / erros ortográficos (respeitando exceções verbais em contexto)
  const direct = PT_BR_DIRECT_CORRECTIONS[lower];
  if (direct !== undefined) {
    if (direct.length === 0 || isContextuallyValidDirectException(lower, context)) {
      return { valid: true, suggestions: [] };
    }
    return {
      valid: false,
      suggestions: getRankedPortugueseSuggestions(trimmed, 5, context),
      reason: stripAccents(direct[0]) === lower ? 'accent' : 'typo',
    };
  }

  // 2. Verifica violações explícitas das regras ortográficas do português (-cao, -avel, n antes de p/b, etc.)
  if (hasOrthographicViolation(lower)) {
    return {
      valid: false,
      suggestions: getRankedPortugueseSuggestions(trimmed, 5, context),
      reason: 'orthographic_rule',
    };
  }

  // 3. Palavra reconhecida pelo léxico validado (210k+ formas) ou pela morfologia produtiva do português
  // (Avaliada ANTES de qualquer busca de distância de edição para jamais marcar palavras válidas como "gosto" ou "fruta" como erro!)
  if (isKnownOrMorphologicallyValid(lower)) {
    return { valid: true, suggestions: [] };
  }

  // 4. Palavra não reconhecida: verifica se falta apenas acento/cedilha em palavra ou radical verbal conhecido
  const stripped = stripAccents(lower);
  if (stripped === lower) {
    const accentedForms = unaccentedIndex!.get(stripped);
    const accentedVerbForms = findAccentedVerbStemMatches(lower);
    if ((accentedForms && accentedForms.length > 0) || accentedVerbForms.length > 0) {
      return {
        valid: false,
        suggestions: getRankedPortugueseSuggestions(trimmed, 5, context),
        reason: 'accent',
      };
    }
  }

  // 5. Terminações -encia / -ancia não ambíguas sem acento
  if (
    lower.length >= 6 &&
    /(encia|encias|ancia|ancias)$/.test(lower) &&
    !VERB_AMBIGUOUS_ENCIA_ANCIA.has(lower)
  ) {
    return {
      valid: false,
      suggestions: getRankedPortugueseSuggestions(trimmed, 5, context),
      reason: 'accent',
    };
  }

  // 6. Palavra desconhecida no léxico: gera sugestões ranqueadas pelo contexto e classifica como typo ou unknown_word
  const suggestions = getRankedPortugueseSuggestions(trimmed, 5, context);
  if (suggestions.length > 0) {
    const bestStripped = stripAccents(suggestions[0].toLowerCase());
    const dist = damerauLevenshtein(stripped, bestStripped, 2);
    if (dist <= 2) {
      return {
        valid: false,
        suggestions,
        reason: 'typo',
      };
    }
  }

  return {
    valid: false,
    suggestions,
    reason: 'unknown_word',
  };
}
