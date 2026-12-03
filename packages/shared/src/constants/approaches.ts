export interface ApproachGuideItem {
  code: string;
  name: string;
  shortDescription: string;
  idealFor: string;
  style: 'STRUCTURED' | 'REFLECTIVE' | 'RELATIONAL' | 'INTEGRATIVE';
}

export const APPROACHES: ApproachGuideItem[] = [
  {
    code: 'TCC',
    name: 'Terapia Cognitivo-Comportamental (TCC)',
    shortDescription:
      'Prática e focada no presente: identifica padrões de pensamento e constrói ferramentas concretas para lidar com emoções e hábitos.',
    idealFor: 'Ansiedade, fobias, depressão, TDAH, insônia e quem gosta de exercícios estruturados entre sessões.',
    style: 'STRUCTURED',
  },
  {
    code: 'PSICANALISE',
    name: 'Psicanálise',
    shortDescription:
      'Aprofunda a escuta sobre história de vida, padrões inconscientes e conflitos emocionais com espaço aberto de elaboração.',
    idealFor: 'Autoconhecimento profundo, repetições em relacionamentos, angústias persistentes e sentido de vida.',
    style: 'REFLECTIVE',
  },
  {
    code: 'ACT',
    name: 'Terapia de Aceitação e Compromisso (ACT)',
    shortDescription:
      'Combina atenção plena e clareza de valores pessoais para agir com propósito mesmo na presença de pensamentos difíceis.',
    idealFor: 'Estresse crônico, perfeccionismo, burnout, transições de carreira e flexibilidade emocional.',
    style: 'STRUCTURED',
  },
  {
    code: 'GESTALT',
    name: 'Gestalt-Terapia',
    shortDescription:
      'Foco no aqui-e-agora, consciência corporal e emocional, incentivando autenticidade e responsabilidade nas escolhas.',
    idealFor: 'Dificuldade de expressar emoções, conflitos interpessoais, autoestima e bloqueios criativos.',
    style: 'RELATIONAL',
  },
  {
    code: 'SISTEMICA',
    name: 'Terapia Sistêmica',
    shortDescription:
      'Observa o indivíduo dentro de suas redes de vínculos (família, casal, trabalho) para transformar dinâmicas relacionais.',
    idealFor: 'Terapia de casal, conflitos familiares, parentalidade e limites saudáveis.',
    style: 'RELATIONAL',
  },
  {
    code: 'HUMANISTA',
    name: 'Abordagem Centrada na Pessoa (Humanista)',
    shortDescription:
      'Acolhimento empático e não julgador que fortalece a autonomia e o potencial de crescimento pessoal.',
    idealFor: 'Luto, insegurança, crises de identidade e quem busca um espaço seguro de escuta afetiva.',
    style: 'INTEGRATIVE',
  },
];

export const SPECIALTIES = [
  'Ansiedade e Estresse',
  'Depressão e Humor',
  'Burnout e Carreira',
  'TDAH e Neurodivergência',
  'Relacionamentos e Casal',
  'Autoestima e Autoconhecimento',
  'Luto e Transições de Vida',
  'Sono e Hábitos Saudáveis',
  'Conflitos Familiares',
  'Trauma e Regulação Emocional',
] as const;

export const TARGET_AUDIENCE_SUGGESTIONS = [
  'Adultos',
  'Jovens e Universitários',
  'Adolescentes',
  'Casais',
  'Famílias',
  'Idosos',
  'Público LGBTQIA+',
  'Profissionais de Tecnologia',
  'Gestantes e Puérperas',
] as const;

export const LANGUAGE_SUGGESTIONS = [
  'Português',
  'Inglês',
  'Espanhol',
  'Libras',
  'Francês',
  'Italiano',
] as const;

export interface WorksheetFieldDef {
  key: string;
  label: string;
  placeholder: string;
  kind?: 'textarea' | 'text' | 'scale';
  min?: number;
  max?: number;
  scaleHint?: string;
}

export interface WorksheetDef {
  title: string;
  description: string;
  badge: string;
  fields: readonly WorksheetFieldDef[];
}

export const WORKSHEET_DEFINITIONS: Record<
  | 'CBT_THOUGHT_RECORD'
  | 'TRIGGER_MAP'
  | 'WHEEL_OF_LIFE'
  | 'WEEKLY_REFLECTION'
  | 'GRATITUDE_WINS'
  | 'BEHAVIORAL_EXPERIMENT'
  | 'SLEEP_HYGIENE_LOG'
  | 'VALUES_COMPASS',
  WorksheetDef
> = {
  CBT_THOUGHT_RECORD: {
    title: 'Registro de Pensamentos (TCC)',
    badge: 'TCC',
    description: 'Mapeie uma situação desafiadora, o pensamento automático e uma resposta mais equilibrada.',
    fields: [
      { key: 'situation', label: 'O que aconteceu? (Situação)', placeholder: 'Descreva o contexto de forma objetiva...', kind: 'textarea' },
      { key: 'automaticThought', label: 'O que passou pela sua cabeça?', placeholder: 'Qual foi o pensamento automático na hora?', kind: 'textarea' },
      { key: 'emotionIntensityBefore', label: 'Intensidade da emoção no momento', placeholder: '0 a 10', kind: 'scale', min: 0, max: 10, scaleHint: '0 = muito leve • 10 = muito intensa' },
      { key: 'emotion', label: 'Qual(is) emoção(ões) você sentiu?', placeholder: 'Ex: Ansiedade, frustração, medo, culpa...', kind: 'text' },
      { key: 'evidenceForAgainst', label: 'Evidências a favor e contra esse pensamento', placeholder: 'Que fatos apoiam ou contradizem essa ideia?', kind: 'textarea' },
      { key: 'balancedThought', label: 'Pensamento alternativo mais realista', placeholder: 'Como você enxergaria isso com mais compaixão e clareza?', kind: 'textarea' },
      { key: 'emotionIntensityAfter', label: 'Intensidade da emoção após reavaliar', placeholder: '0 a 10', kind: 'scale', min: 0, max: 10, scaleHint: 'Perceba se houve algum alívio' },
    ],
  },
  TRIGGER_MAP: {
    title: 'Mapa de Gatilhos e Sinais',
    badge: 'Regulação',
    description: 'Identifique situações que disparam desconforto e estratégias que ajudam a regular.',
    fields: [
      { key: 'trigger', label: 'Qual foi o gatilho?', placeholder: 'Situação, conversa, ambiente ou horário...', kind: 'textarea' },
      { key: 'alertLevel', label: 'Nível de ativação / desconforto', placeholder: '0 a 10', kind: 'scale', min: 0, max: 10, scaleHint: '0 = tranquilo • 10 = alerta máximo' },
      { key: 'bodySignals', label: 'Sinais percebidos no corpo', placeholder: 'Ex: aperto no peito, tensão nos ombros, respiração curta', kind: 'text' },
      { key: 'reaction', label: 'Como você reagiu no momento?', placeholder: 'O que fez em seguida?', kind: 'textarea' },
      { key: 'helpfulAction', label: 'O que ajudou (ou pode ajudar) da próxima vez?', placeholder: 'Pausa, respiração, grounding, pedir apoio...', kind: 'textarea' },
    ],
  },
  WHEEL_OF_LIFE: {
    title: 'Check-up das Áreas da Vida',
    badge: 'Autoconhecimento',
    description: 'Avalie rapidamente como estão os pilares do seu momento atual com notas de 1 a 10.',
    fields: [
      { key: 'emotionalHealth', label: 'Saúde Emocional', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: 'Como tem estado seu bem-estar emocional?' },
      { key: 'workStudy', label: 'Trabalho / Estudos', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: 'Equilíbrio e satisfação profissional/acadêmica' },
      { key: 'relationships', label: 'Relacionamentos e Família', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: 'Qualidade dos vínculos e limites' },
      { key: 'restLeisure', label: 'Descanso, Sono e Lazer', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: 'Espaço real para recarregar energia' },
      { key: 'priorityNextWeek', label: 'Qual pilar merece um pequeno passo nesta semana?', placeholder: 'Um gesto realista e possível de cuidado', kind: 'textarea' },
    ],
  },
  WEEKLY_REFLECTION: {
    title: 'Reflexão Pós-Sessão',
    badge: 'Pós-sessão',
    description: 'Consolide os principais insights logo após o atendimento para potencializar a semana.',
    fields: [
      { key: 'keyTakeaway', label: 'Qual foi o principal insight da sessão?', placeholder: 'O que ficou ecoando em você?', kind: 'textarea' },
      { key: 'smallStep', label: 'Qual pequeno experimento quer testar até a próxima sessão?', placeholder: 'Algo concreto e possível', kind: 'textarea' },
      { key: 'questionForNext', label: 'Algo que deseja retomar no próximo encontro', placeholder: 'Tema ou dúvida em aberto', kind: 'textarea' },
    ],
  },
  GRATITUDE_WINS: {
    title: 'Diário de Pequenas Conquistas & Gratidão',
    badge: 'Psicologia Positiva',
    description: 'Treine o olhar para micro-avanços reais do cotidiano — sem positividade tóxica.',
    fields: [
      { key: 'smallWin', label: 'Uma pequena conquista ou limite saudável que você conseguiu hoje', placeholder: 'Mesmo algo simples: fazer uma pausa, dizer não, cumprir uma tarefa...', kind: 'textarea' },
      { key: 'gratefulFor', label: 'Um momento, pessoa ou detalhe que trouxe algum alívio ou conforto', placeholder: 'Algo concreto que aconteceu nesta semana', kind: 'textarea' },
      { key: 'selfCompassion', label: 'O que você diria a um amigo querido passando pelo mesmo momento?', placeholder: 'Uma frase gentil para você mesmo(a)', kind: 'textarea' },
    ],
  },
  BEHAVIORAL_EXPERIMENT: {
    title: 'Experimento Comportamental',
    badge: 'Exposição / TCC',
    description: 'Teste na prática uma hipótese ou receio e compare a previsão com o que realmente aconteceu.',
    fields: [
      { key: 'experimentAction', label: 'Qual comportamento/situação você combinou testar?', placeholder: 'Ex: dar minha opinião na reunião, ir ao local por 15 min...', kind: 'textarea' },
      { key: 'prediction', label: 'O que você achava que ia acontecer?', placeholder: 'Qual era o pior cenário previsto pela mente?', kind: 'textarea' },
      { key: 'beliefBefore', label: 'Quanto você acreditava nessa previsão antes?', placeholder: '0 a 10', kind: 'scale', min: 0, max: 10, scaleHint: '0 = nada • 10 = certeza absoluta' },
      { key: 'actualOutcome', label: 'O que realmente aconteceu na prática?', placeholder: 'Descreva os fatos observados', kind: 'textarea' },
      { key: 'learning', label: 'O que esse experimento te ensinou?', placeholder: 'O que você leva disso para próximas situações?', kind: 'textarea' },
    ],
  },
  SLEEP_HYGIENE_LOG: {
    title: 'Diário de Sono e Desaceleração',
    badge: 'Sono & Rotina',
    description: 'Observe padrões de sono, ritual noturno e como você acordou para ajustar sua rotina.',
    fields: [
      { key: 'bedAndWakeTime', label: 'Horário aproximado que deitou e acordou', placeholder: 'Ex: Deitei 23h30, dormi ~00h10, acordei 07h15', kind: 'text' },
      { key: 'sleepQuality', label: 'Qualidade percebida do sono', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: '1 = muito agitado • 10 = reparador' },
      { key: 'preSleepRoutine', label: 'O que você fez na última hora antes de deitar?', placeholder: 'Telas, café, leitura, respiração, preocupações...', kind: 'textarea' },
      { key: 'morningEnergy', label: 'Como acordou e o que pode facilitar a noite de amanhã?', placeholder: 'Um ajuste simples para testar', kind: 'textarea' },
    ],
  },
  VALUES_COMPASS: {
    title: 'Bússola de Valores (ACT)',
    badge: 'ACT',
    description: 'Conecte suas escolhas da semana com aquilo que realmente importa para você.',
    fields: [
      { key: 'chosenValue', label: 'Qual valor pessoal você quer honrar nesta semana?', placeholder: 'Ex: Presença, autenticidade, cuidado com a saúde, coragem...', kind: 'text' },
      { key: 'alignmentScore', label: 'Quanto suas ações recentes estiveram alinhadas a esse valor?', placeholder: '1 a 10', kind: 'scale', min: 1, max: 10, scaleHint: 'Sem julgamento — apenas observação' },
      { key: 'committedAction', label: 'Uma ação comprometida pequena que aproxima você desse valor', placeholder: 'Quando e como você pode colocar isso em prática?', kind: 'textarea' },
      { key: 'possibleBarrier', label: 'Que pensamento ou obstáculo pode aparecer — e como acolhê-lo?', placeholder: 'Ex: medo de errar, cansaço...', kind: 'textarea' },
    ],
  },
};

export const TASK_CATEGORY_META: Record<
  string,
  { label: string; shortLabel: string; description: string; colorClass: string }
> = {
  WORKSHEET: {
    label: 'Ficha Interativa Digital',
    shortLabel: 'Ficha Interativa',
    description: 'Formulário clínico estruturado com escalas e campos guiados.',
    colorClass: 'bg-[#e8eeea] text-[#1e332a]',
  },
  CHECKLIST: {
    label: 'Checklist de Rotina / Passos',
    shortLabel: 'Checklist',
    description: 'Micro-etapas marcáveis para o paciente concluir aos poucos.',
    colorClass: 'bg-[#e6f4ec] text-[#2d6a4f]',
  },
  BREATHING_MINDFULNESS: {
    label: 'Respiração & Mindfulness',
    shortLabel: 'Respiração',
    description: 'Prática guiada com temporizador respiratório integrado.',
    colorClass: 'bg-[#e8f1f5] text-[#24556b]',
  },
  SOMATIC_BODY: {
    label: 'Prática Somática / Grounding',
    shortLabel: 'Grounding',
    description: 'Ancoragem sensorial 5-4-3-2-1 e relaxamento corporal.',
    colorClass: 'bg-[#eef0f7] text-[#3c4a75]',
  },
  EXPOSURE_EXPERIMENT: {
    label: 'Experimento Comportamental',
    shortLabel: 'Experimento',
    description: 'Pequeno desafio prático com registro de previsão e resultado.',
    colorClass: 'bg-[#fef3e2] text-[#9a5f17]',
  },
  COGNITIVE_EXERCISE: {
    label: 'Exercício Cognitivo',
    shortLabel: 'Cognitivo',
    description: 'Questionamento socrático, reestruturação ou foco atencional.',
    colorClass: 'bg-[#f3edf7] text-[#5c3d75]',
  },
  BEHAVIORAL_HABIT: {
    label: 'Hábito / Rotina Saudável',
    shortLabel: 'Hábito',
    description: 'Pequeno compromisso recorrente entre sessões.',
    colorClass: 'bg-[#edf5ee] text-[#2d5a38]',
  },
  REFLECTION: {
    label: 'Reflexão / Escrita Terapêutica',
    shortLabel: 'Reflexão',
    description: 'Pergunta aberta para elaboração emocional tranquila.',
    colorClass: 'bg-[#f5f0e8] text-[#6b5336]',
  },
  READING_MEDIA: {
    label: 'Leitura / Mídia Comentada',
    shortLabel: 'Mídia',
    description: 'Texto, vídeo ou áudio acompanhado de uma reflexão guiada.',
    colorClass: 'bg-[#f4eceb] text-[#6e3b38]',
  },
};

export const RECOMMENDATION_TYPE_LABELS: Record<string, string> = {
  BOOK: 'Livro',
  ARTICLE: 'Artigo',
  VIDEO: 'Vídeo',
  PODCAST: 'Podcast',
  AUDIO_EXERCISE: 'Áudio Guiado',
  TOOL: 'Ferramenta / App',
  MOVIE_SERIES: 'Filme / Série',
  PLAYLIST_MUSIC: 'Playlist / Som',
};

export const MOOD_CONTEXT_TAGS = [
  'Sono bom',
  'Cansaço',
  'Trabalho',
  'Sobrecarga',
  'Família',
  'Exercício',
  'Pausa',
  'Terapia',
  'Gratidão',
  'Social',
] as const;

export interface AftercareProtocolPreset {
  id: string;
  tag: string;
  title: string;
  pathwayName: string;
  category:
    | 'WORKSHEET'
    | 'CHECKLIST'
    | 'BREATHING_MINDFULNESS'
    | 'SOMATIC_BODY'
    | 'EXPOSURE_EXPERIMENT'
    | 'COGNITIVE_EXERCISE'
    | 'BEHAVIORAL_HABIT'
    | 'REFLECTION';
  worksheetType?: keyof typeof WORKSHEET_DEFINITIONS;
  frequencyLabel: string;
  description: string;
  checklistItems?: string[];
}

export const AFTERCARE_PROTOCOL_PRESETS: readonly AftercareProtocolPreset[] = [
  {
    id: 'cbt-thought',
    tag: 'Ansiedade • TCC',
    title: 'Registro de Pensamento Automático',
    pathwayName: 'Regulação da Ansiedade',
    category: 'WORKSHEET',
    worksheetType: 'CBT_THOUGHT_RECORD',
    frequencyLabel: '2x esta semana ou quando houver gatilho',
    description:
      'Escolha uma situação que gerou ansiedade ou autocobrança nesta semana e preencha os campos com calma. Não precisa buscar a "resposta perfeita" — apenas observar com curiosidade.',
  },
  {
    id: 'sleep-checklist',
    tag: 'Sono & Rotina',
    title: 'Ritual de Desaceleração Noturna (30 min)',
    pathwayName: 'Higiene do Sono',
    category: 'CHECKLIST',
    frequencyLabel: 'Diário por 5 noites',
    description:
      'Teste este pequeno ritual antes de dormir para sinalizar ao cérebro que o dia de demandas terminou. Marque os passos que conseguir realizar — progresso importa mais que perfeição.',
    checklistItems: [
      'Reduzir luzes fortes e telas 30 minutos antes de deitar',
      'Fazer "descarrego mental" anotando 3 pendências de amanhã num papel',
      'Tomar chá morno, banho relaxante ou ler 5 páginas leves',
      'Realizar 3 ciclos de respiração lenta já deitado(a)',
    ],
  },
  {
    id: 'breathing-478',
    tag: 'Regulação Aguda',
    title: 'Pausa de Respiração Guiada 4-7-8',
    pathwayName: 'Regulação da Ansiedade',
    category: 'BREATHING_MINDFULNESS',
    frequencyLabel: '1x ao dia ou em momentos de tensão',
    description:
      'Use o guia visual de respiração integrado nesta atividade por 4 ciclos completos. Ao final, conte brevemente como seu corpo respondeu antes e depois da prática.',
    checklistItems: [
      'Escolher uma postura confortável e soltar os ombros',
      'Completar 4 ciclos no temporizador respiratório integrado',
      'Observar a mudança no ritmo cardíaco e na tensão facial',
    ],
  },
  {
    id: 'grounding-54321',
    tag: 'Grounding • Somático',
    title: 'Ancoragem Sensorial 5-4-3-2-1',
    pathwayName: 'Aterrissagem no Presente',
    category: 'SOMATIC_BODY',
    frequencyLabel: 'Sempre que a mente acelerar',
    description:
      'Quando perceber pensamentos acelerados ou desconexão, percorra os 5 sentidos abaixo para trazer sua atenção de volta ao aqui e agora.',
    checklistItems: [
      '5 coisas que consigo VER ao meu redor agora',
      '4 sensações físicas que consigo TOCAR (pés no chão, tecido, temperatura)',
      '3 sons diferentes que consigo OUVIR neste ambiente',
      '2 cheiros ou aromas perceptíveis no momento',
      '1 ponto de apoio ou frase gentil para mim agora',
    ],
  },
  {
    id: 'behavioral-exp',
    tag: 'Coragem • TCC',
    title: 'Experimento de Limite Saudável',
    pathwayName: 'Limites & Burnout',
    category: 'EXPOSURE_EXPERIMENT',
    worksheetType: 'BEHAVIORAL_EXPERIMENT',
    frequencyLabel: '1x até a próxima sessão',
    description:
      'Escolha uma situação pequena onde costuma dizer "sim" por culpa ou receio, teste um limite respeitoso e registre o que previu versus o que realmente ocorreu.',
  },
  {
    id: 'values-act',
    tag: 'ACT • Propósito',
    title: 'Bússola de Valores da Semana',
    pathwayName: 'Autoconhecimento & Valores',
    category: 'WORKSHEET',
    worksheetType: 'VALUES_COMPASS',
    frequencyLabel: '1x no início da semana',
    description:
      'Identifique um valor importante para você e planeje uma ação comprometida simples e viável para os próximos dias.',
  },
  {
    id: 'post-session',
    tag: 'Pós-Sessão',
    title: 'Síntese e Eco da Nossa Sessão',
    pathwayName: 'Acompanhamento Contínuo',
    category: 'WORKSHEET',
    worksheetType: 'WEEKLY_REFLECTION',
    frequencyLabel: 'Nas primeiras 24h após a sessão',
    description:
      'Reserve 3 minutinhos após nosso encontro para registrar o que mais ficou vivo em você e o pequeno passo que deseja testar nesta semana.',
  },
  {
    id: 'gratitude-wins',
    tag: 'Autoestima',
    title: 'Pequenas Conquistas da Semana',
    pathwayName: 'Fortalecimento da Autoestima',
    category: 'WORKSHEET',
    worksheetType: 'GRATITUDE_WINS',
    frequencyLabel: '2x a 3x na semana',
    description:
      'Anote micro-vitórias reais que normalmente passam despercebidas pelo olhar autocrítico.',
  },
] as const;

export const EMERGENCY_RESOURCES = {
  bannerText:
    'A Psicolaria não substitui atendimento de urgência ou emergência. Se estiver em crise ou sofrimento intenso, busque ajuda imediata.',
  cvvPhone: '188',
  cvvLabel: 'CVV — Centro de Valorização da Vida (24h, gratuito)',
  samuPhone: '192',
  samuLabel: 'SAMU — Emergência Médica',
} as const;

export function recommendApproaches(input: {
  stylePreference: 'PRACTICAL' | 'DEEP_REFLECTION' | 'RELATIONSHIPS' | 'UNSURE';
  mainGoal?: string;
}): ApproachGuideItem[] {
  if (input.stylePreference === 'PRACTICAL') {
    return APPROACHES.filter((a) => a.code === 'TCC' || a.code === 'ACT');
  }
  if (input.stylePreference === 'DEEP_REFLECTION') {
    return APPROACHES.filter((a) => a.code === 'PSICANALISE' || a.code === 'HUMANISTA');
  }
  if (input.stylePreference === 'RELATIONSHIPS') {
    return APPROACHES.filter((a) => a.code === 'SISTEMICA' || a.code === 'GESTALT');
  }
  return APPROACHES.filter((a) => a.code === 'TCC' || a.code === 'HUMANISTA' || a.code === 'ACT');
}
