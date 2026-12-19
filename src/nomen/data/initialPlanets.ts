import { PlanetRecord } from '../types/nomen';

export const INITIAL_PLANETS_SYSTEM: PlanetRecord[] = [
  {
    orbitPosition: 1,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Inabitável',
    physicalTraits: 'Planeta interior mais próximo da estrela central; temperaturas extremas.',
    historicalNotes: 'Registrado em cartas astronômicas primordiais como o Vigia Incandescente.',
  },
  {
    orbitPosition: 2,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Hostil',
    physicalTraits: 'Mundo rochoso envolto por atmosfera densa e reflexiva.',
    historicalNotes: 'Associado nas lendas a presságios de transição e metamorfose.',
  },
  {
    orbitPosition: 3,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Potencialmente Habitável',
    physicalTraits: 'Esfera árida com anéis tênues e vestígios de canais secos.',
    historicalNotes: 'Objeto de estudos intensos pelas academias de observação astronômica.',
  },
  {
    orbitPosition: 4,
    officialName: '',
    traditionalNames: [
      { culture: 'Valeniano', name: '' },
      { culture: 'Zorviano', name: '' },
      { culture: 'Valkea', name: '' },
      { culture: 'Etéreo', name: '' }
    ],
    habitabilityStatus: 'Habitado',
    physicalTraits: 'O planeta habitado do sistema estelar. Mares, continentes e atmosfera equilibrada.',
    historicalNotes: 'Mundo berço das civilizações conhecidas e palco dos acontecimentos das eras.',
  },
  {
    orbitPosition: 5,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Inabitável',
    physicalTraits: 'Gigante gasoso com sistemas de tempestades perenes e dezenas de luas.',
    historicalNotes: 'Ponto focal de mitologias antigas que o consideravam o escudo do sistema.',
  },
  {
    orbitPosition: 6,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Inabitável',
    physicalTraits: 'Gigante gasoso com complexo majestoso de anéis luminosos de gelo e rocha.',
    historicalNotes: 'Reverenciado pelas ordens de observação como a Coroa Celeste.',
  },
  {
    orbitPosition: 7,
    officialName: '',
    traditionalNames: [],
    habitabilityStatus: 'Hostil',
    physicalTraits: 'Planeta exterior gelado nos limites da luz estelar, envolto em sombras eternas.',
    historicalNotes: 'Fronteira exterior do sistema; órbita excêntrica e lenta.',
  },
];

export const EMPTY_PLANETS_SYSTEM: PlanetRecord[] = [1, 2, 3, 4, 5, 6, 7].map((orbitPosition) => ({
  orbitPosition,
  officialName: '',
  traditionalNames: [],
  habitabilityStatus: 'Desconhecido',
  physicalTraits: '',
  historicalNotes: '',
}));
