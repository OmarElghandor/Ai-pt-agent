import type { ChatLessonPlan } from './types';

/** Pinned plans for acceptance dialogue R1 (bank directions blocks 0–1). */

export const R1_BLOCK1: ChatLessonPlan = {
  topic_eg: 'الاتجاهات',
  title_eg: 'يمين وشمال',
  items: [
    { tl: 'à direita', eg: 'على اليمين' },
    { tl: 'à esquerda', eg: 'على الشمال' },
    { tl: 'vira', eg: 'لف' },
  ],
  tasks: [
    {
      eg: 'صاحبك سألك الصيدلية فين، وهي على يمينكم. قوله على اليمين.',
      accepted_tl: [
        'À direita.',
        'É à direita.',
        'Está à direita.',
        { tl: 'A farmácia está à direita.', extra: true },
        { tl: 'A farmácia fica à direita.', extra: true },
      ],
      item_indexes: [0],
    },
    {
      eg: 'إنت ماشي مع صاحبك والصيدلية على يمينكم. قوله يلف يمين.',
      accepted_tl: ['Vira à direita.'],
      item_indexes: [0, 2],
    },
    {
      eg: 'صاحبك عايز يروح السوبرماركت وهو على شماله. قوله يلف شمال.',
      accepted_tl: ['Vira à esquerda.'],
      item_indexes: [1, 2],
    },
  ],
};

export const R1_BLOCK2: ChatLessonPlan = {
  topic_eg: 'الاتجاهات',
  title_eg: 'على طول وقريب وبعيد',
  items: [
    { tl: 'vai sempre em frente', eg: 'امشي على طول' },
    { tl: 'perto', eg: 'قريب' },
    { tl: 'longe', eg: 'بعيد' },
  ],
  tasks: [
    {
      eg: 'صاحبك سألك فين المحطة وهي قدامه على طول. قوله يمشي على طول.',
      accepted_tl: ['Vai sempre em frente.', 'Segue sempre em frente.'],
      item_indexes: [0],
    },
    {
      eg: 'صاحبك سألك عن الكافيه وهو قريب. قوله قريب.',
      accepted_tl: ['Está perto.', 'É perto.', 'Fica perto.'],
      item_indexes: [1],
    },
    {
      eg: 'صاحبك سألك عن المتحف وهو بعيد. قوله بعيد.',
      accepted_tl: ['Está longe.', 'É longe.', 'Fica longe.'],
      item_indexes: [2],
    },
  ],
};
