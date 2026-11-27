/**
 * Simulated tutor roster.
 *
 * Six teaching personas with deliberately different methods: how they correct,
 * how much English they use, how fast they speak, and how much they scaffold.
 * These are characters for the product, not real people and not a directory of
 * contractors. The availability module treats each id as a stable key.
 */

export type CorrectionStyle = 'inline' | 'delayed' | 'never';
export type Scaffolding = 'high' | 'medium' | 'low';

export type TutorVoice = `zh-CN-${string}Neural`;

export interface TutorBand {
  min: number;
  max: number;
  label: string;
}

export interface SignaturePhrase {
  hanzi: string;
  pinyin: string;
  gloss: string;
}

export interface TutorMethod {
  label: string;
  detail: string;
}

export interface Tutor {
  id: string;
  name: {
    hanzi: string;
    pinyin: string;
  };
  displayName: string;
  city: string;
  region: string;
  register: string;
  band: TutorBand;
  traits: readonly [string, string, string];
  /** Speaking pace relative to a neutral tutor. 0.8 is slower, 1.1 is faster. */
  speechRate: number;
  /** Share of tutor speech that is English, from 0 to 1. */
  englishRatio: number;
  correctionStyle: CorrectionStyle;
  scaffolding: Scaffolding;
  speechHabits: string;
  signature: SignaturePhrase;
  avatar: {
    initial: string;
    hue: number;
  };
  voice: TutorVoice;
  method: TutorMethod;
}

export const disclaimer =
  'These tutors are simulated personas, not real people. Their voices are synthetic Azure speech, and nothing on this page books a real session.';

export const TUTOR_ROSTER: readonly Tutor[] = [
  {
    id: 'shen-yin',
    name: { hanzi: '沈音', pinyin: 'Shěn Yīn' },
    displayName: 'Tutor Shen',
    city: 'Tianjin',
    region: 'northern mainland',
    register: 'Tone-first drill, standard 普通话',
    band: { min: 1, max: 3, label: 'HSK 1–3' },
    traits: ['exacting', 'brisk', 'unfailingly consistent'],
    speechRate: 0.8,
    englishRatio: 0.12,
    correctionStyle: 'inline',
    scaffolding: 'high',
    speechHabits:
      'Speaks at 0.8× pace and stops mid-sentence to isolate the syllable. English appears only when she names a tone number.',
    signature: {
      hanzi: '声调不准，重来。',
      pinyin: 'Shēngdiào bù zhǔn, chónglái.',
      gloss: 'The tone is off. Again.',
    },
    avatar: { initial: 'S', hue: 210 },
    voice: 'zh-CN-XiaochenNeural',
    method: {
      label: 'Corrects in-line',
      detail:
        'Audits tone on every syllable. She interrupts the error, isolates the syllable, and makes you repeat it twice before the sentence continues.',
    },
  },
  {
    id: 'lu-chen',
    name: { hanzi: '陆辰', pinyin: 'Lù Chén' },
    displayName: 'Tutor Lu',
    city: 'Shanghai',
    region: "Jing'an district",
    register: 'Immersive 普通话, no translation',
    band: { min: 2, max: 6, label: 'HSK 2–6' },
    traits: ['reserved', 'precise', 'dryly funny'],
    speechRate: 0.95,
    englishRatio: 0,
    correctionStyle: 'delayed',
    scaffolding: 'low',
    speechHabits:
      'Speaks at a normal pace and never translates. He recasts your error in his next sentence and saves the explanation for a ninety-second recap.',
    signature: {
      hanzi: '我们用中文说。',
      pinyin: 'Wǒmen yòng Zhōngwén shuō.',
      gloss: "We'll say it in Chinese.",
    },
    avatar: { initial: 'L', hue: 262 },
    voice: 'zh-CN-YunyangNeural',
    method: {
      label: 'No English above HSK 3',
      detail:
        'Holds the whole session in Chinese. At HSK 1–2 he points at a picture rather than translate; above HSK 3 there is no English at all.',
    },
  },
  {
    id: 'zhao-jingsheng',
    name: { hanzi: '赵京生', pinyin: 'Zhào Jīngshēng' },
    displayName: 'Tutor Zhao',
    city: 'Beijing',
    region: 'Dongcheng hutong',
    register: 'Colloquial 京味儿, heavy 儿化',
    band: { min: 2, max: 5, label: 'HSK 2–5' },
    traits: ['gregarious', 'warmly nosy', 'a storyteller'],
    speechRate: 1.1,
    englishRatio: 0.2,
    correctionStyle: 'delayed',
    scaffolding: 'medium',
    speechHabits:
      'Chats at 1.1× pace, drops 儿化 on almost every noun, and lets a small error slide if the story is still moving.',
    signature: {
      hanzi: '这事儿啊，得慢慢儿来。',
      pinyin: 'Zhè shìr a, děi màn mānr lái.',
      gloss: 'This sort of thing has to be taken slowly.',
    },
    avatar: { initial: 'Z', hue: 30 },
    voice: 'zh-CN-YunjianNeural',
    method: {
      label: 'Beijing 儿化 in every sentence',
      detail:
        'Retells what you said the way a Beijing neighbour would, then drills the 儿化 and neutral-tone reductions that make it sound local.',
    },
  },
  {
    id: 'lin-jiarong',
    name: { hanzi: '林佳蓉', pinyin: 'Lín Jiāróng' },
    displayName: 'Tutor Lin',
    city: 'Taipei',
    region: "Da'an district, Taiwan",
    register: 'Taiwan 国语, soft sentence particles',
    band: { min: 2, max: 4, label: 'HSK 2–4' },
    traits: ['patient', 'observant', 'lightly teasing'],
    speechRate: 0.9,
    englishRatio: 0.3,
    correctionStyle: 'delayed',
    scaffolding: 'high',
    speechHabits:
      'Keeps a gentle 0.9× pace, glues sentences together with 啦, 喔 and 耶, and uses almost no 儿化. She corrects after the exchange, never inside it.',
    signature: {
      hanzi: '没关系，我们再来一次喔。',
      pinyin: 'Méi guānxi, wǒmen zài lái yí cì o.',
      gloss: "It's all right, let's try once more, okay?",
    },
    avatar: { initial: 'L', hue: 340 },
    voice: 'zh-CN-XiaoxiaoNeural',
    method: {
      label: 'Taiwan Mandarin, fewer 儿化',
      detail:
        'Contrasts Taiwan 国语 with mainland 普通话: lighter retroflexes, different neutral-tone habits, and particles such as 啦 and 喔.',
    },
  },
  {
    id: 'gu-zhiyuan',
    name: { hanzi: '顾之远', pinyin: 'Gù Zhīyuǎn' },
    displayName: 'Tutor Gu',
    city: 'Suzhou',
    region: 'Jiangnan',
    register: 'Literary register, 成语 and classical allusion',
    band: { min: 5, max: 9, label: 'HSK 5–9' },
    traits: ['wry', 'bookish', 'unhurried'],
    speechRate: 0.78,
    englishRatio: 0.25,
    correctionStyle: 'delayed',
    scaffolding: 'low',
    speechHabits:
      'Speaks slowly in complete paragraphs, lets you finish, then answers with a 成语 that reframes what you said.',
    signature: {
      hanzi: '熟能生巧，但先得把话说清楚。',
      pinyin: 'Shú néng shēng qiǎo, dàn xiān děi bǎ huà shuō qīngchu.',
      gloss: 'Practice makes perfect, but first make yourself clear.',
    },
    avatar: { initial: 'G', hue: 165 },
    voice: 'zh-CN-YunzeNeural',
    method: {
      label: 'Teaches through 成语',
      detail:
        'Builds each session around one 成语 or classical allusion, then traces it back to the modern sentence you actually need.',
    },
  },
  {
    id: 'he-rui',
    name: { hanzi: '何锐', pinyin: 'Hé Ruì' },
    displayName: 'Tutor He',
    city: 'Zhengzhou',
    region: 'Henan exam belt',
    register: 'Exam register, HSK scoring language',
    band: { min: 3, max: 6, label: 'HSK 3–6' },
    traits: ['blunt', 'competitive', 'oddly encouraging'],
    speechRate: 1.05,
    englishRatio: 0.35,
    correctionStyle: 'inline',
    scaffolding: 'low',
    speechHabits:
      'Talks fast, interrupts a wrong structure immediately, and puts a number on it: that sentence costs two points on HSK 4 writing.',
    signature: {
      hanzi: '这句话，扣两分。',
      pinyin: 'Zhè jù huà, kòu liǎng fēn.',
      gloss: 'That sentence costs you two points.',
    },
    avatar: { initial: 'H', hue: 6 },
    voice: 'zh-CN-YunfengNeural',
    method: {
      label: 'Scores you out loud',
      detail:
        'Grades each answer against HSK descriptors and says exactly which band a mistake would cost you.',
    },
  },
];

export function getTutor(id: string): Tutor | undefined {
  return TUTOR_ROSTER.find((tutor) => tutor.id === id);
}

/** HSK bands are 1–9. Band 7 covers the joint 7–9 paper. */
export function tutorsForBand(band: number): Tutor[] {
  return TUTOR_ROSTER.filter(
    (tutor) => band >= tutor.band.min && band <= tutor.band.max,
  );
}
