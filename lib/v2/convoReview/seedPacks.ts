/**
 * Hand seed packs for conversation review (21 §9).
 * Surfaces copied from the doc — do not invent Portuguese/Arabic.
 */
import type { ConvoAccepted, ConvoBeat, ConvoPack, ConvoScene } from './types';

function A(...tls: string[]): ConvoAccepted[] {
  return tls.map((tl) => ({ tl }));
}

function beat(partial: ConvoBeat): ConvoBeat {
  return partial;
}

/** Pack W1 · window [1] (21 §9.1) */
export function packW1(): ConvoPack {
  const scenes: ConvoScene[] = [
    { id: 's1', title_eg: '☀️ أول صباح في المكتب', place_eg: 'المكتب', time_eg: 'الصبح' },
    { id: 's2', title_eg: '🌤 العصر، الأسانسير', place_eg: 'الأسانسير', time_eg: 'العصر' },
    { id: 's3', title_eg: '🌙 بالليل، باب العمارة', place_eg: 'باب العمارة', time_eg: 'بالليل' },
  ];
  const beats: ConvoBeat[] = [
    beat({
      id: 'w1.s1.b1',
      scene: 's1',
      kind: 'act',
      narration_eg:
        'أول يوم شغل. الصبح، داخل المكتب ولقيت إينيش قاعدة على مكتبها.',
      accepted: A('Bom dia!', 'Olá!', 'Olá, bom dia!'),
      nudge: [{ tl: 'Boa tarde!', note_eg: 'لسه الصبح ☀️' }],
      hint_eg: 'لسه الصبح ☀️',
      help_first_words: 'Bom dia…',
      targets: [
        { item_id: 'phrase.good_morning', skill: 'speaking' },
        { item_id: 'phrase.hello', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s1.b2',
      scene: 's1',
      kind: 'reply',
      speaker: 'ines',
      line_tl: 'Bom dia! Como se chama?',
      line_ar: 'صباح الخير! اسمك إيه؟',
      accepted: A('Chamo-me {name}.', 'Olá! Chamo-me {name}.'),
      hint_eg: 'بتسألك عن اسمك',
      help_first_words: 'Chamo-me…',
      targets: [
        { item_id: 'phrase.whats_your_name', skill: 'listening' },
        { item_id: 'phrase.my_name_is', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s1.b3',
      scene: 's1',
      kind: 'reply',
      speaker: 'ines',
      line_tl: 'Muito prazer!',
      line_ar: 'تشرفنا!',
      accepted: A('Igualmente.', 'Muito prazer!'),
      hint_eg: 'رد على كلمته بأدب',
      help_first_words: 'Igualmente…',
      next_line: 'Igualmente!',
      targets: [
        { item_id: 'phrase.nice_to_meet', skill: 'listening' },
        { item_id: 'phrase.likewise', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s1.b4',
      scene: 's1',
      kind: 'act',
      narration_eg: 'لسه ما سألتِهاش عن اسمها. اسألها.',
      accepted: A('Como se chama?'),
      hint_eg: 'عايز تعرف اسمها',
      help_first_words: 'Como se…',
      next_line: 'Chamo-me Inês.',
      targets: [{ item_id: 'phrase.whats_your_name', skill: 'speaking' }],
    }),
    beat({
      id: 'w1.s2.b5',
      scene: 's2',
      kind: 'act',
      narration_eg:
        'الساعة ٣ العصر. الأسانسير فتح، وكارلوس المدير خارج منه ماسك ملف.',
      accepted: A('Boa tarde!', 'Olá, boa tarde!'),
      nudge: [{ tl: 'Olá!', note_eg: 'ده المدير، سلّم بتحية الوقت' }],
      hint_eg: 'بقينا بعد الضهر 🌤',
      help_first_words: 'Boa tarde…',
      after_correct_eg: 'بقينا بعد الضهر 🌤',
      targets: [{ item_id: 'phrase.good_afternoon', skill: 'speaking' }],
    }),
    beat({
      id: 'w1.s2.b6',
      scene: 's2',
      kind: 'reply',
      speaker: 'carlos',
      line_tl: 'Boa tarde! Como se chama?',
      line_ar: 'مساء الخير! اسمك إيه؟',
      accepted: A('Chamo-me {name}.'),
      hint_eg: 'نفس اللي إينيش سألتهولك الصبح',
      help_first_words: 'Chamo-me…',
      targets: [
        { item_id: 'phrase.whats_your_name', skill: 'listening' },
        { item_id: 'phrase.my_name_is', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s2.b7',
      scene: 's2',
      kind: 'reply',
      speaker: 'carlos',
      line_tl: 'Muito prazer.',
      line_ar: 'تشرفنا.',
      accepted: A('Igualmente.', 'Muito prazer.'),
      hint_eg: 'رد على كلمته بأدب',
      help_first_words: 'Igualmente…',
      targets: [
        { item_id: 'phrase.nice_to_meet', skill: 'listening' },
        { item_id: 'phrase.likewise', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s3.b8',
      scene: 's3',
      kind: 'act',
      narration_eg:
        'الساعة ٩ بالليل، راجع البيت. دونا جراسا جارتك واقفة على باب العمارة.',
      accepted: A('Boa noite!', 'Olá, boa noite!', 'Boa noite, Dona Graça!'),
      hint_eg: 'الدنيا ليل 🌙',
      help_first_words: 'Boa noite…',
      targets: [{ item_id: 'phrase.good_night', skill: 'speaking' }],
    }),
    beat({
      id: 'w1.s3.b9',
      scene: 's3',
      kind: 'act',
      speaker: 'graca',
      narration_eg: 'إنت لسه ساكن جديد ومتعرفش اسمها. اسألها.',
      line_tl: 'Boa noite!',
      line_ar: 'تصبح على خير!',
      accepted: A('Como se chama?'),
      hint_eg: 'عايز تعرف اسمها',
      help_first_words: 'Como se…',
      targets: [{ item_id: 'phrase.whats_your_name', skill: 'speaking' }],
    }),
    beat({
      id: 'w1.s3.b10',
      scene: 's3',
      kind: 'reply',
      speaker: 'graca',
      line_tl: 'Chamo-me Graça. Muito prazer!',
      line_ar: 'اسمي جراسا. تشرفنا!',
      accepted: A('Igualmente.', 'Muito prazer!'),
      hint_eg: 'زي ما رديت على إينيش',
      help_first_words: 'Igualmente…',
      targets: [
        { item_id: 'phrase.nice_to_meet', skill: 'listening' },
        { item_id: 'phrase.likewise', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w1.s3.b11',
      scene: 's3',
      kind: 'act',
      narration_eg: 'يوم طويل 😴 داخل تنام. ودّعها.',
      accepted: A('Boa noite!', 'Boa noite, Dona Graça!'),
      hint_eg: 'نفس تحية الليل بتنفع للوداع',
      help_first_words: 'Boa noite…',
      targets: [{ item_id: 'phrase.good_night', skill: 'speaking' }],
    }),
    // Comebacks
    beat({
      id: 'w1.cb.good_morning',
      scene: 's1',
      kind: 'comeback',
      narration_eg: 'تاني يوم الصبح، داخل المكتب.',
      accepted: A('Bom dia!'),
      hint_eg: 'لسه الصبح ☀️',
      targets: [{ item_id: 'phrase.good_morning', skill: 'speaking' }],
      optional: true,
    }),
    beat({
      id: 'w1.cb.my_name_is',
      scene: 's3',
      kind: 'comeback',
      narration_eg: 'عامل توصيل على الباب.',
      line_tl: 'Boa noite! Como se chama?',
      accepted: A('Chamo-me {name}.'),
      hint_eg: 'بيسألك عن اسمك',
      targets: [{ item_id: 'phrase.my_name_is', skill: 'speaking' }],
      optional: true,
    }),
    beat({
      id: 'w1.cb.likewise',
      scene: 's1',
      kind: 'comeback',
      narration_eg: 'تياجو عند ماكينة القهوة.',
      line_tl: 'Muito prazer!',
      accepted: A('Igualmente.'),
      hint_eg: 'رد على كلمته',
      targets: [{ item_id: 'phrase.likewise', skill: 'speaking' }],
      optional: true,
    }),
  ];

  return {
    window_key: '1',
    window_days: [1],
    version: 'seed-1',
    status: 'ready',
    scenes,
    beats,
    comebacks: {
      'phrase.good_morning': 'w1.cb.good_morning',
      'phrase.hello': 'w1.cb.good_morning',
      'phrase.my_name_is': 'w1.cb.my_name_is',
      'phrase.likewise': 'w1.cb.likewise',
    },
  };
}

/** Pack W2 · window [2, 1] (21 §9.2) — condensed seed covering required fields. */
export function packW2(): ConvoPack {
  const scenes: ConvoScene[] = [
    { id: 's1', title_eg: '☀️ تاني يوم، مطبخ المكتب' },
    { id: 's2', title_eg: '📞 اجتماع مع إينيش' },
    { id: 's3', title_eg: '🌤 العصر، الأسانسير مع كارلوس' },
    { id: 's4', title_eg: '🌇 آخر اليوم' },
    { id: 's5', title_eg: '🌙 بالليل، على السلم' },
  ];
  const beats: ConvoBeat[] = [
    beat({
      id: 'w2.s1.b1',
      scene: 's1',
      kind: 'act',
      narration_eg:
        'تاني يوم في الشغل، الصبح. داخل مطبخ المكتب، وتياجو واقف ماسك موزة.',
      accepted: A('Bom dia!', 'Olá!', 'Olá, bom dia!'),
      hint_eg: 'لسه الصبح ☀️',
      targets: [
        { item_id: 'phrase.good_morning', skill: 'speaking' },
        { item_id: 'phrase.hello', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w2.s1.b2',
      scene: 's1',
      kind: 'reply',
      speaker: 'tiago',
      line_tl: 'Bom dia! Tudo bem?',
      accepted: A(
        'Tudo bem, obrigado.',
        'Tudo bem, obrigado. E tu?',
        'Estou bem, obrigado.',
      ),
      accepted_f: A(
        'Tudo bem, obrigada.',
        'Tudo bem, obrigada. E tu?',
        'Estou bem, obrigada.',
      ),
      hint_eg: 'بيسألك عن حالك',
      help_first_words: 'Tudo bem…',
      targets: [
        { item_id: 'phrase.how_are_you', skill: 'listening' },
        { item_id: 'phrase.fine_thanks', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w2.s1.b3',
      scene: 's1',
      kind: 'follow_up',
      narration_eg: 'تياجو قد سنك. ارجع اسأله هو كمان.',
      line_tl: 'Tudo bem!',
      accepted: A('E tu?', 'Tudo bem?', 'E tu, tudo bem?'),
      hint_eg: 'نفس سؤاله، رجّعهوله',
      requires: { previous_missing: 'E tu' },
      targets: [{ item_id: 'phrase.how_are_you', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s1.b4',
      scene: 's1',
      kind: 'reply',
      speaker: 'tiago',
      line_tl: 'Chamo-me Tiago. E tu?',
      accepted: A('Chamo-me {name}.'),
      hint_eg: 'قالك اسمه وبيسألك عن اسمك',
      targets: [{ item_id: 'phrase.my_name_is', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s1.b5',
      scene: 's1',
      kind: 'reply',
      speaker: 'tiago',
      line_tl: 'Muito prazer!',
      accepted: A('Igualmente.', 'Muito prazer!'),
      hint_eg: 'رد على كلمته',
      targets: [
        { item_id: 'phrase.nice_to_meet', skill: 'listening' },
        { item_id: 'phrase.likewise', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w2.s2.b5b',
      scene: 's2',
      kind: 'act',
      narration_eg:
        'قبل الاجتماع، زميلة جديدة واقفة عند الباب. اسألها عن اسمها.',
      accepted: A('Como se chama?', 'Olá! Como se chama?'),
      hint_eg: 'عايز تعرف اسمها',
      help_first_words: 'Como se…',
      targets: [{ item_id: 'phrase.whats_your_name', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s2.b6',
      scene: 's2',
      kind: 'act',
      narration_eg:
        'إنت في اجتماع مع إينيش، وتليفونك رن. لازم تطلع دقيقة وترجع.',
      line_tl: 'Até já!',
      speaker: 'ines',
      accepted: A('Já volto!', 'Já volto.'),
      hint_eg: 'قولها إنك راجع على طول',
      targets: [
        { item_id: 'phrase.ill_be_back', skill: 'speaking' },
        { item_id: 'verb.voltar', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w2.s3.b7',
      scene: 's3',
      kind: 'act',
      narration_eg: 'الساعة ٣، ودخلت الأسانسير لقيت كارلوس المدير جوه.',
      accepted: A('Boa tarde!', 'Olá, boa tarde!'),
      nudge: [{ tl: 'Olá!', note_eg: 'ده المدير، سلّم بتحية الوقت' }],
      hint_eg: 'بقينا بعد الضهر 🌤',
      targets: [{ item_id: 'phrase.good_afternoon', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s3.b8',
      scene: 's3',
      kind: 'act',
      speaker: 'carlos',
      narration_eg: 'اسأله عن حاله، بأدب عشان ده المدير.',
      line_tl: 'Boa tarde!',
      accepted: A('Como está?', 'Boa tarde! Como está?'),
      nudge: [
        { tl: 'Tudo bem?', note_eg: 'دي للصحاب، فيه طريقة أشيك' },
      ],
      hint_eg: 'السؤال المؤدب عن الحال',
      targets: [{ item_id: 'phrase.how_are_you_formal', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s3.b9',
      scene: 's3',
      kind: 'reply',
      speaker: 'carlos',
      line_tl: 'Estou bem, obrigado. E o senhor?',
      accepted: A(
        'Estou bem, obrigado.',
        'Tudo bem, obrigado.',
        'Bem, obrigado.',
      ),
      accepted_f: A(
        'Estou bem, obrigada.',
        'Tudo bem, obrigada.',
        'Bem, obrigada.',
      ),
      hint_eg: 'رجّعلك السؤال',
      targets: [{ item_id: 'phrase.im_fine', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s4.b10',
      scene: 's4',
      kind: 'reply',
      speaker: 'ines',
      narration_eg: 'الساعة ٦، إينيش لابسة الجاكيت وماشية.',
      line_tl: 'Até amanhã!',
      accepted: A(
        'Até amanhã!',
        'Até amanhã, Inês!',
        'Adeus!',
        'Tchau!',
      ),
      hint_eg: 'هتشوفها بكرة الصبح',
      targets: [{ item_id: 'phrase.see_you_tomorrow', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s5.b11',
      scene: 's5',
      kind: 'act',
      narration_eg:
        'الساعة ٩ بالليل، قابلت دونا جراسا على السلم نازلة بالشنطة. سلّم عليها واسألها عن حالها بأدب.',
      accepted: A(
        'Boa noite! Como está?',
        'Boa noite, Dona Graça! Como está?',
        'Como está?',
      ),
      nudge: [{ tl: 'Tudo bem?', note_eg: 'هي كبيرة في السن… السؤال المؤدب' }],
      hint_eg: 'هي كبيرة في السن… السؤال المؤدب',
      targets: [
        { item_id: 'phrase.good_night', skill: 'speaking' },
        { item_id: 'phrase.how_are_you_formal', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w2.s5.b12',
      scene: 's5',
      kind: 'reply',
      speaker: 'graca',
      line_tl: 'Estou bem, obrigada. E o senhor?',
      accepted: A(
        'Estou bem, obrigado.',
        'Bem, obrigado.',
        'Tudo bem, obrigado.',
      ),
      accepted_f: A(
        'Estou bem, obrigada.',
        'Bem, obrigada.',
        'Tudo bem, obrigada.',
      ),
      hint_eg: 'رجّعتلك السؤال',
      targets: [{ item_id: 'phrase.im_fine', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.s5.b13',
      scene: 's5',
      kind: 'act',
      narration_eg: 'هي نازلة وإنت طالع. ودّعها.',
      accepted: A('Adeus!', 'Boa noite!', 'Até amanhã!', 'Tchau!'),
      hint_eg: 'سلام وإنت ماشي',
      targets: [{ item_id: 'phrase.bye', skill: 'speaking' }],
    }),
    beat({
      id: 'w2.cb.fine_thanks',
      scene: 's1',
      kind: 'comeback',
      optional: true,
      narration_eg: 'مانويل على باب الكافيه.',
      line_tl: 'Bom dia! Tudo bem?',
      accepted: A('Tudo bem, obrigado.'),
      hint_eg: 'بيسألك عن حالك',
      targets: [{ item_id: 'phrase.fine_thanks', skill: 'speaking' }],
    }),
  ];

  return {
    window_key: '2-1',
    window_days: [2, 1],
    version: 'seed-1',
    status: 'ready',
    scenes,
    beats,
    comebacks: {
      'phrase.fine_thanks': 'w2.cb.fine_thanks',
    },
  };
}

/** Pack W3 · window [3, 2, 1] (21 §9.3) — reference café day. */
export function packW3(): ConvoPack {
  const scenes: ConvoScene[] = [
    { id: 's1', title_eg: '☕ كافيه مانويل، الساعة ٨ الصبح' },
    { id: 's2', title_eg: '👋 تياجو داخل الكافيه' },
    { id: 's3', title_eg: '👵 دونا جراسا في الكافيه' },
    { id: 's4', title_eg: '📞 تليفون والحساب' },
    { id: 's5', title_eg: '🌤🌙 نفس اليوم بعدين' },
  ];

  const drinkAccepted: ConvoAccepted[] = [
    { tl: 'Queria um café, por favor.', slot: 'drink', slot_value: 'café' },
    { tl: 'Queria um galão, por favor.', slot: 'drink', slot_value: 'galão' },
    { tl: 'Queria um chá, por favor.', slot: 'drink', slot_value: 'chá' },
    { tl: 'Queria uma água, por favor.', slot: 'drink', slot_value: 'água' },
    {
      tl: 'Queria um café, se faz favor.',
      slot: 'drink',
      slot_value: 'café',
    },
  ];

  const beats: ConvoBeat[] = [
    beat({
      id: 'w3.s1.b1',
      scene: 's1',
      kind: 'act',
      narration_eg:
        'الساعة ٨ الصبح. داخل كافيه مانويل قبل الشغل، والكافيه فيه ناس.',
      accepted: A('Bom dia!', 'Bom dia a todos!', 'Olá, bom dia!'),
      nudge: [{ tl: 'Olá!', note_eg: 'لسه الصبح ☀️' }],
      hint_eg: 'لسه الصبح ☀️',
      after_correct_eg:
        'حلوة a todos دي، كده الكل هيرد عليك 😄',
      targets: [
        { item_id: 'phrase.good_morning', skill: 'speaking' },
        { item_id: 'phrase.hello', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s1.b2',
      scene: 's1',
      kind: 'reply',
      speaker: 'manuel',
      line_tl: 'Bom dia! Tudo bem?',
      accepted: A(
        'Tudo bem, obrigado.',
        'Tudo bem, obrigado. E tu?',
        'Estou bem, obrigado.',
      ),
      accepted_f: A(
        'Tudo bem, obrigada.',
        'Tudo bem, obrigada. E tu?',
        'Estou bem, obrigada.',
      ),
      hint_eg: 'بيسألك عن حالك',
      targets: [
        { item_id: 'phrase.how_are_you', skill: 'listening' },
        { item_id: 'phrase.fine_thanks', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s1.b3',
      scene: 's1',
      kind: 'follow_up',
      narration_eg: 'مانويل قد سنك؛ ارجع اسأله هو كمان.',
      line_tl: 'Tudo bem!',
      accepted: A('E tu?', 'Tudo bem?'),
      hint_eg: 'نفس سؤاله، رجّعهوله',
      requires: { previous_missing: 'E tu' },
      targets: [{ item_id: 'phrase.how_are_you', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.s1.b4',
      scene: 's1',
      kind: 'act_open',
      slot: 'drink',
      slot_values: ['café', 'galão', 'chá', 'água'],
      narration_eg: 'بص على المنيو واطلب المشروب اللي نفسك فيه.',
      line_tl: 'Um café.',
      speaker: 'manuel',
      accepted: drinkAccepted,
      nudge: [
        {
          tl: 'Um café, por favor.',
          note_eg: 'تمام، وبـ Queria تبقى أشيك',
        },
      ],
      hint_eg:
        'اطلب بأدب: الكلمة اللي بتبدأ بيها الطلب، وبعدين المشروب',
      help_first_words: 'Queria um…',
      next_line: 'Um {drink}.',
      targets: [
        { item_id: 'phrase.order_coffee', skill: 'speaking' },
        { pattern_id: 'pattern.queria_um_uma', skill: 'speaking' },
        { item_id: 'word.coffee', skill: 'speaking' },
        { item_id: 'word.galao', skill: 'speaking' },
        { item_id: 'word.tea', skill: 'speaking' },
        { item_id: 'word.water', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s1.b5',
      scene: 's1',
      kind: 'reply',
      speaker: 'manuel',
      line_tl: 'Com leite?',
      accepted: A(
        'Com leite, por favor.',
        'Sim, com leite.',
        'Sim, por favor.',
        'Não, obrigado.',
      ),
      requires: { slot: 'drink', slot_in: ['café', 'chá'] },
      hint_eg: 'بيسألك عن حاجة تتحط في المشروب',
      targets: [
        { item_id: 'phrase.with_milk', skill: 'listening' },
        { item_id: 'word.milk', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s1.b6',
      scene: 's1',
      kind: 'reply',
      speaker: 'manuel',
      narration_eg: 'شايف الباستيل دي ناتا في الفاترينة؟ 😋',
      line_tl: 'Mais alguma coisa?',
      accepted: A(
        'Queria um pastel de nata, por favor.',
        'Um pastel de nata, por favor.',
        'E um pastel de nata.',
      ),
      hint_eg: 'بيسألك عايز حاجة تانية',
      targets: [
        { item_id: 'phrase.anything_else', skill: 'listening' },
        { item_id: 'word.pastel_de_nata', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s1.b7',
      scene: 's1',
      kind: 'reply',
      speaker: 'manuel',
      line_tl: 'Um pastel de nata. Mais alguma coisa?',
      accepted: A('Só isto, obrigado.', 'Não, só isto, obrigado.'),
      accepted_f: A('Só isto, obrigada.', 'Não, só isto, obrigada.'),
      hint_eg: 'مش عايز حاجة تانية',
      targets: [
        { item_id: 'phrase.anything_else', skill: 'listening' },
        { item_id: 'phrase.thats_all', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s2.b8',
      scene: 's2',
      kind: 'reply',
      speaker: 'tiago',
      narration_eg:
        'باب الكافيه اتفتح ودخل شاب شكله زميل جديد في شغلك.',
      line_tl: 'Olá! Bom dia! Como se chama?',
      accepted: A(
        'Chamo-me {name}.',
        'Olá! Chamo-me {name}.',
        'Bom dia! Chamo-me {name}.',
      ),
      hint_eg: 'بيسألك عن حاجة تخصك إنت',
      targets: [
        { item_id: 'phrase.whats_your_name', skill: 'listening' },
        { item_id: 'phrase.my_name_is', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s2.b9',
      scene: 's2',
      kind: 'reply',
      speaker: 'tiago',
      line_tl: 'Muito prazer!',
      accepted: A('Igualmente.', 'Muito prazer!'),
      hint_eg: 'رد على كلمته',
      targets: [
        { item_id: 'phrase.nice_to_meet', skill: 'listening' },
        { item_id: 'phrase.likewise', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s2.b10',
      scene: 's2',
      kind: 'act',
      narration_eg: 'لسه معرفتش اسمه. اسأله.',
      line_tl: 'Chamo-me Tiago.',
      speaker: 'tiago',
      accepted: A('Como se chama?'),
      hint_eg: 'عايز تعرف اسمه',
      targets: [{ item_id: 'phrase.whats_your_name', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.s2.b11',
      scene: 's2',
      kind: 'act_open',
      slot: 'drink2',
      slot_values: ['água', 'chá'],
      narration_eg: 'وإنت كمان عطشان 🥵',
      line_tl: 'Um café, por favor.',
      speaker: 'tiago',
      accepted: A(
        'Queria uma água, por favor.',
        'Uma água, se faz favor.',
        'Uma água, por favor.',
        'Queria um chá, por favor.',
        'Um chá, por favor.',
      ),
      hint_eg: 'اطلب الحاجة اللي تروي عطشك',
      targets: [
        { item_id: 'word.water', skill: 'speaking' },
        { item_id: 'word.tea', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s3.b12',
      scene: 's3',
      kind: 'act',
      narration_eg:
        'دونا جراسا جارتك الكبيرة في السن دخلت تشتري عيش. سلّم عليها واسألها عن حالها بأدب.',
      accepted: A(
        'Bom dia! Como está?',
        'Bom dia, Dona Graça! Como está?',
        'Como está?',
      ),
      nudge: [
        {
          tl: 'Tudo bem?',
          note_eg: 'هي كبيرة في السن… فيه طريقة أشيك',
        },
      ],
      hint_eg: 'السؤال المؤدب عن الحال',
      targets: [{ item_id: 'phrase.how_are_you_formal', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.s3.b13',
      scene: 's3',
      kind: 'reply',
      speaker: 'graca',
      line_tl: 'Estou bem, obrigada. E o senhor?',
      accepted: A(
        'Estou bem, obrigado.',
        'Bem, obrigado.',
        'Tudo bem, obrigado.',
      ),
      accepted_f: A(
        'Estou bem, obrigada.',
        'Bem, obrigada.',
        'Tudo bem, obrigada.',
      ),
      hint_eg: 'رجّعتلك السؤال',
      after_correct_eg:
        'E o senhor دي عشان إنت راجل؛ لو ست هتسمع E a senhora',
      targets: [{ item_id: 'phrase.im_fine', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.s4.b14',
      scene: 's4',
      kind: 'act',
      narration_eg: 'تليفونك رن؛ لازم تطلع برا دقيقة وترجع. قول لمانويل.',
      line_tl: 'Até já!',
      speaker: 'manuel',
      accepted: A('Já volto!', 'Já volto.'),
      hint_eg: 'قوله إنك راجع على طول',
      targets: [
        { item_id: 'phrase.ill_be_back', skill: 'speaking' },
        { item_id: 'verb.voltar', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s4.b15',
      scene: 's4',
      kind: 'act',
      optional: true,
      narration_eg: 'رجعت وخلّصت، وعايز تدفع.',
      line_tl: 'Obrigado!',
      speaker: 'manuel',
      accepted: A('A conta, se faz favor.', 'A conta, por favor.'),
      hint_eg: 'اطلب الورقة اللي فيها اللي هتدفعه',
      targets: [
        { item_id: 'rw.day3.a_conta_se_faz_favor', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s4.b16',
      scene: 's4',
      kind: 'act',
      narration_eg: 'ماشي على الشغل، وهتعدّي عليه بكرة الصبح. ودّعه.',
      line_tl: 'Até amanhã!',
      speaker: 'manuel',
      accepted: A(
        'Até amanhã!',
        'Obrigado, até amanhã!',
        'Adeus!',
        'Tchau!',
      ),
      hint_eg: 'هتشوفه بكرة',
      targets: [
        { item_id: 'phrase.see_you_tomorrow', skill: 'speaking' },
        { item_id: 'phrase.bye', skill: 'speaking' },
      ],
    }),
    beat({
      id: 'w3.s5.b17',
      scene: 's5',
      kind: 'act',
      narration_eg: 'الساعة ٤ العصر، كارلوس المدير عدّى جنب مكتبك.',
      accepted: A('Boa tarde!', 'Olá, boa tarde!'),
      nudge: [{ tl: 'Olá!', note_eg: 'بقينا بعد الضهر 🌤' }],
      hint_eg: 'بقينا بعد الضهر 🌤',
      targets: [{ item_id: 'phrase.good_afternoon', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.s5.b18',
      scene: 's5',
      kind: 'act',
      narration_eg: 'الساعة ٩ بالليل، طالع البيت ودونا جراسا على الباب تاني.',
      accepted: A('Boa noite!', 'Boa noite, Dona Graça!'),
      hint_eg: 'الدنيا ليل 🌙',
      targets: [{ item_id: 'phrase.good_night', skill: 'speaking' }],
    }),
    beat({
      id: 'w3.cb.order',
      scene: 's1',
      kind: 'comeback',
      optional: true,
      narration_eg: 'عايز حاجة سخنة قبل النوم',
      line_tl: 'Boa noite!',
      speaker: 'manuel',
      accepted: A('Queria um chá, por favor.', 'Queria um café, por favor.'),
      hint_eg: 'اطلب بأدب',
      targets: [
        { item_id: 'phrase.order_coffee', skill: 'speaking' },
        { item_id: 'word.tea', skill: 'speaking' },
        { pattern_id: 'pattern.queria_um_uma', skill: 'speaking' },
      ],
    }),
  ];

  // learner turns excluding optional comebacks for count: 18 acts - need 10-17
  // We have b1-b18 = 18 + follow_up + comeback. Filter: main path without optional is ~17.
  // Count non-optional: 18 - 1 optional (b15) - 1 comeback = 16? 
  // beats: 1-14,16-18 = 17 non-optional if we exclude b15 and cb. follow_up counts.
  // List non-optional: b1..b14, b16,b17,b18 = 17, plus b3 follow_up already in 1-14. Good (17).

  return {
    window_key: '3-2-1',
    window_days: [3, 2, 1],
    version: 'seed-1',
    status: 'ready',
    scenes,
    beats,
    comebacks: {
      'phrase.order_coffee': 'w3.cb.order',
      'pattern.queria_um_uma': 'w3.cb.order',
    },
  };
}

export const SEED_PACKS: ConvoPack[] = [packW1(), packW2(), packW3()];

export function seedPackByWindowKey(key: string): ConvoPack | null {
  return SEED_PACKS.find((p) => p.window_key === key) ?? null;
}
