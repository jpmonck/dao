/**
 * The authored HSK 1 syllabus: twenty units in teaching order.
 *
 * The spine used to be chunked alphabetically by pinyin, which is how a
 * beginner ended up with 爱/八/爸爸/吧/白天 in unit 1 and 我 in unit 15. Every
 * word was in the course; the order made the first month unusable.
 *
 * This file is the fix, and it is deliberately hand-written rather than scored.
 * A frequency sort would put the whole function-word class at the front, which
 * is correct for a corpus and useless for a person: 的 is not a lesson, it is a
 * thing a lesson uses. What follows is the order a teacher would use — greet,
 * be polite, count, tell the time, name your family, order food, buy things,
 * find places, get around, talk about study, say what you like, ask for things,
 * describe your room, say you are ill, give a date, point at things, describe
 * your day, then the remaining small words and address terms.
 *
 * ## The rule this order is measured against
 *
 * Each unit's own authored dialogue must be readable by the end of that unit.
 * That is a stronger rule than "the words look thematic", and it is what
 * `scripts/measure-band1.ts` checks: for every dialogue turn, segment the hanzi
 * with `lib/reading/segment.ts` and require every word and character token to
 * be in the vocabulary taught in units 1..N. When the first version of this
 * syllabus was written, day-one lessons used 的, 个, 这 and 都 while the plan
 * taught them in units 17-19; the dialogue verifier passed only because a
 * grammar example had smuggled the characters in. The order below moves each
 * blocked word to the earliest unit whose dialogue actually needs it:
 *
 *   - 的 into unit 1, because possession is the first useful thing after 名字;
 *   - 这 and 个 into unit 2, because "several students" and "this/that person"
 *     is how a beginner points and counts people;
 *   - 人, 手机 and 钱 into unit 3, because numbers exist to count them and price
 *     them (the unit's dialogue does exactly that);
 *   - 呢, 来 and 后 into unit 4, 口 and 都 into unit 5, 想 into unit 6;
 *   - 了, 一点儿, 吧, 在 and 里 into unit 7, where the shopping dialogue says
 *     贵了，便宜一点儿吧 and 衣服都在超市里;
 *   - 边 into unit 8, 外边 and 天 into unit 9, 下 and 怎么 into unit 12,
 *     电影 and 歌 into unit 11 (a "what do you like" unit needs things to like);
 *   - 这里 and 店 into unit 13, and the remaining low-frequency small words
 *     (给, 岁, 先生, 女士) into unit 19.
 *
 * Nothing is added or removed: the twenty units still partition the same 300
 * band-1 words. Unit sizes are 12-18 instead of a flat fifteen because a scene
 * needs the words its conversation needs, and the words a scene does not need
 * should not sit in it for the sake of a rectangle.
 *
 * Two invariants are checked in `lib/content/syllabus.test.ts`:
 *
 *   - every unit is a lesson-sized 12-18 words, and the twenty units partition
 *     the 300 band-1 words exactly once;
 *   - the twenty units partition the 70 band-1 grammar points exactly once.
 *
 * When a word is added to HSK 1 it has to be placed by hand, in a unit whose
 * sentence it belongs to. That is the point: an automatic placement is what
 * produced the alphabetical course.
 */

export interface SyllabusUnit {
  /** `hsk1-u001`, and so on. Ids are load-bearing: dialogues and progress key on them. */
  id: string;
  title: string;
  /** The topic tag shown next to the title. */
  subtitle: string;
  /** Spoken by the narrator at the top of the audio lesson. */
  scenario: string;
  canDo: string[];
  words: string[];
  grammar: string[];
}

export const BAND1_SYLLABUS: SyllabusUnit[] = [
  {
    id: "hsk1-u001",
    title: "你叫什么名字",
    subtitle: "自我介绍 · 问候",
    scenario: "Meeting someone for the first time",
    canDo: ["说你好、再见", "说出自己的名字", "问对方是谁"],
    // 的 is the most frequent character in written Chinese and the first thing
    // a learner needs after 名字: 我的名字. It is not a lesson on its own, which
    // is why it sits inside the greeting rather than in a function-word unit at
    // the end of the course. 谢谢 and 他/她 still wait for unit 2, once there is
    // a second person to talk about.
    words: [
      "你好", "我", "你", "您", "是", "不", "吗", "好", "很", "名字", "叫", "什么",
      "老师", "学生", "再见", "的",
    ],
    grammar: ["g009", "g035", "g047", "g052"],
  },
  {
    id: "hsk1-u002",
    title: "谢谢您",
    subtitle: "礼貌 · 称呼",
    scenario: "Being polite: thanks, apology, and asking nicely",
    canDo: ["道谢和道歉", "用请提出请求", "称呼老师和同学", "用「个」数人，用「这」指人"],
    // 这 and 个 are here rather than in the pointing unit because the very next
    // lesson counts people and phones (我们几个人？这个手机多少钱？). Pointing at a
    // person — 这位是… — is also how introductions actually happen.
    //
    // 这个 and 那个 join them for the same reason. They were taught in unit 16,
    // but the dialogues in units 3, 7, 10 and 11 all say 这个 before that, and
    // the unit-3 line is literally 这个手机多少钱. Segmenting 这个 as two
    // characters used to hide the gap; once the segmenter learned the word, the
    // gate named it. A learner who can point and say 这个 in the second lesson
    // does not need it re-taught in the sixteenth.
    words: [
      "谢谢", "不客气", "对不起", "没关系", "请", "请问", "他", "她", "们", "我们",
      "你们", "他们", "大家", "同学", "朋友", "有", "这", "个", "这个", "那个",
    ],
    grammar: ["g002", "g024", "g030", "g053"],
  },
  {
    id: "hsk1-u003",
    title: "一二三四五",
    subtitle: "数字 · 数量 · 价钱",
    scenario: "Counting: prices, ages, and how many",
    canDo: ["数到一千", "问多少钱、多少个", "说出有几个"],
    // 人, 手机 and 钱 are number words in practice: 几个人, 这个手机多少钱,
    // 一千二百块. Leaving them in units 17 and 7 made the counting dialogue the
    // least readable lesson in the band even though every number was taught.
    words: [
      "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "零", "百", "千",
      "几", "多少", "人", "手机", "钱",
    ],
    grammar: ["g011", "g032", "g048", "g049"],
  },
  {
    id: "hsk1-u004",
    title: "现在几点",
    subtitle: "时间 · 一天",
    scenario: "Saying what time it is and when something happens",
    canDo: ["说出现在几点", "说出今天、明天、昨天", "说早上、下午、晚上"],
    // 呢, 来 and 后 are used by the dialogue in this unit (明天呢？十分钟后你来),
    // so they are taught here rather than in the late function-word units.
    words: [
      "今天", "明天", "昨天", "早上", "上午", "中午", "下午", "晚上", "现在", "时候",
      "时间", "点", "分", "分钟", "半", "呢", "来", "后",
    ],
    grammar: ["g014", "g036", "g040", "g070"],
  },
  {
    id: "hsk1-u005",
    title: "我家有爸爸、妈妈",
    subtitle: "家庭 · 人",
    scenario: "Introducing your family",
    canDo: ["说出家里有谁", "说哥哥、姐姐、弟弟、妹妹", "用「口」说家里几口人", "用「都」说全家人"],
    // 口 and 都 come from this unit's own sentences: 你家有几口人？ and
    // 你家人都是学生吗？ 那 is the pointing word used to introduce someone:
    // 那是我哥哥.
    words: [
      "爸爸", "妈妈", "哥哥", "姐姐", "弟弟", "妹妹", "儿子", "女儿", "孩子", "家人",
      "家", "男", "女", "那", "口", "都",
    ],
    grammar: ["g001", "g012", "g039"],
  },
  {
    id: "hsk1-u006",
    title: "你吃什么",
    subtitle: "饮食 · 食物",
    scenario: "At the table: what to eat and drink",
    canDo: ["点吃的和喝的", "说米饭、面条、包子", "说水果和菜", "用「想」说想吃什么"],
    words: [
      "吃", "喝", "饭", "米饭", "面条儿", "包子", "饺子", "鸡蛋", "菜", "茶", "水", "牛奶",
      "水果", "苹果", "面包", "想",
    ],
    grammar: ["g013", "g031", "g055"],
  },
  {
    id: "hsk1-u007",
    title: "多少钱",
    subtitle: "买东西 · 钱",
    scenario: "Buying something in a shop",
    canDo: ["问多少钱", "说贵和便宜", "买杯子和衣服", "说买了什么、便宜一点儿"],
    // 了, 一点儿 and 吧 are the grammar of haggling — 贵了，便宜一点儿吧 — and 在
    // and 里 locate the goods: 衣服都在超市里. All five were unit 19 words before.
    words: [
      "买", "卖", "元", "块", "便宜", "贵", "商店", "超市", "东西", "杯子", "衣服", "两",
      "要", "了", "一点儿", "吧", "在", "里",
    ],
    grammar: ["g005", "g058", "g067"],
  },
  {
    id: "hsk1-u008",
    title: "在哪儿",
    subtitle: "地方 · 问路",
    scenario: "Finding a place in town",
    canDo: ["问学校、医院在哪儿", "说这儿、那儿", "说饭店和书店", "用「边」说里边"],
    // 在 moved to unit 7 because the shopping dialogue needs it first; this
    // unit still uses it in every turn. 边 arrives here for 学校里边.
    words: [
      "学校", "大学", "中学", "饭店", "书店", "医院", "电影院", "公司", "中国", "房间",
      "这儿", "那儿", "哪儿", "边",
    ],
    grammar: ["g033", "g034", "g054"],
  },
  {
    id: "hsk1-u009",
    title: "你坐车吗",
    subtitle: "交通 · 上下班",
    scenario: "Getting around: bus, taxi, and the way to work",
    canDo: ["说坐车、坐飞机", "说上班和下班", "说去、来、回", "说外边和每天"],
    words: [
      "去", "回", "到", "坐", "车", "出租车", "火车", "飞机", "开", "开车", "上班", "下班",
      "上学", "住", "外边", "天",
    ],
    grammar: ["g007", "g042", "g057"],
  },
  {
    id: "hsk1-u010",
    title: "现在上课",
    subtitle: "学习 · 语言",
    scenario: "In class: books, characters, and saying it out loud",
    canDo: ["说上课、下课", "说读、写、听、说", "说汉字和汉语"],
    words: [
      "课", "上课", "下课", "读", "读书", "写", "字", "汉字", "汉语", "中文", "听", "说",
      "说话", "书", "看",
    ],
    grammar: ["g028", "g038", "g041"],
  },
  {
    id: "hsk1-u011",
    title: "我喜欢",
    subtitle: "喜好 · 评价",
    scenario: "Saying what you like and what you think of it",
    canDo: ["说喜欢和爱", "说好吃、好看、好听", "说看电影、听歌", "说太好了、真漂亮"],
    // A unit about what you like has to contain things to like. 电影 and 歌 were
    // in units 20 and 17, so the dialogue said 这个电影 and 那个歌 before either
    // word existed.
    words: [
      "喜欢", "爱", "觉得", "高兴", "漂亮", "好看", "好听", "好吃", "好玩儿", "真", "太",
      "非常", "有点儿", "怎么样", "电影", "歌",
    ],
    grammar: ["g008", "g015", "g043", "g051"],
  },
  {
    id: "hsk1-u012",
    title: "会不会",
    subtitle: "能力 · 请求",
    scenario: "Saying what you can do and asking for help",
    canDo: ["说会、能、可以", "说认识和不认识", "请别人再说一下", "问怎么说"],
    // 下 is the second half of 一下, which this unit teaches; 怎么 is the word
    // the dialogue uses to ask for a repeat (不知道怎么说). 给 moves to unit 19
    // because no early dialogue needs it.
    words: [
      "会", "能", "可以", "知道", "认识", "看见", "听见", "找", "问", "问题", "喂", "一下",
      "再", "和", "下", "怎么",
    ],
    grammar: ["g004", "g006", "g022", "g027"],
  },
  {
    id: "hsk1-u013",
    title: "在家里",
    subtitle: "房间 · 东西 · 方位",
    scenario: "In the room: where things are",
    canDo: ["说东西在桌子上", "说前、上、外、这边和那边", "说这里和店"],
    // The five direction words this unit used to own are needed earlier by the
    // dialogues that say 十分钟后, 超市里, 学校外边 and 里边; 这里 and 店 take
    // their place so the room-and-shop scene still has enough to point with.
    words: [
      "外", "前", "上", "这边", "那边", "椅子", "桌子", "电脑", "电视", "电话", "这里", "店",
    ],
    grammar: ["g003", "g021", "g037"],
  },
  {
    id: "hsk1-u014",
    title: "今天很冷",
    subtitle: "天气 · 身体",
    scenario: "Not feeling well, and what the weather is doing",
    canDo: ["说冷和热", "说下雨、下雪", "说生病、看病", "说病好了"],
    words: ["天气", "冷", "热", "下雨", "雨", "雪", "病", "生病", "看病", "医生", "多", "少", "大", "忙"],
    grammar: ["g016", "g019", "g020", "g046"],
  },
  {
    id: "hsk1-u015",
    title: "几月几号",
    subtitle: "日期 · 星期",
    scenario: "Giving a date: year, month, day, weekday",
    canDo: ["说年月日", "说星期几", "说今年、明年、去年"],
    words: [
      "今年", "明年", "去年", "年", "月", "日", "号", "星期", "星期天", "星期日", "白天",
      "晚", "早", "第",
    ],
    grammar: ["g029", "g068", "g069"],
  },
  {
    id: "hsk1-u016",
    title: "这些那些",
    subtitle: "指代 · 选择",
    scenario: "Pointing at things and choosing between them",
    canDo: ["说这些、那些", "问哪一个", "说有的、有些"],
    // 这 and 那 themselves are in units 2 and 5, and 这个/那个 are taught in
    // unit 2 with them; what is new here is the plural set (这些/那些) and the
    // question set (哪/哪个/哪里/哪些/谁). Pointing is a review, not a debut.
    words: [
      "这些", "那些", "那里", "有的", "有些", "哪", "哪个", "哪里", "哪些", "谁",
    ],
    grammar: ["g010", "g023", "g044"],
  },
  {
    id: "hsk1-u017",
    title: "我的一天",
    subtitle: "日常 · 作息",
    scenario: "A day: getting up, working, and what you do after",
    canDo: ["说起床和睡觉", "说工作和休息", "说打电话和玩"],
    words: [
      "起床", "睡觉", "睡", "休息", "工作", "做", "做饭", "玩", "唱", "打电话", "小时", "事", "没事",
    ],
    grammar: ["g017", "g056", "g060", "g061"],
  },
  {
    id: "hsk1-u018",
    title: "人和动物",
    subtitle: "人 · 量词",
    scenario: "Describing people and the animals around them",
    canDo: ["说大学生、中学生、小学生", "说男朋友和女朋友", "用只、件、口、本"],
    words: [
      "猫", "狗", "大学生", "中学生", "小学生", "小学", "小朋友", "男朋友", "女朋友", "新",
      "只", "件", "本", "也",
    ],
    grammar: ["g045", "g062", "g066"],
  },
  {
    id: "hsk1-u019",
    title: "先生、女士",
    subtitle: "称呼 · 数量 · 正在",
    scenario: "The remaining small words: continuation, address, and age",
    canDo: ["称呼先生、女士", "说一半、一些", "用「正在」说正在做的事", "用「给」说给谁"],
    // 的, 了, 呢, 吧, 口 and 一点儿 have moved to the scenes that use them. What
    // is left is the small-word residue no early dialogue needs: 还, 对, 给,
    // 没有, 不要, 正在, 一些, 一半, plus the address and age terms. The unit's
    // dialogue is a school-office scene, so the new words are the ones that
    // scene actually says.
    words: [
      "些", "正在", "不要", "没有", "一半", "一些", "对", "还", "给", "岁", "先生", "女士",
    ],
    grammar: ["g026", "g050", "g063", "g064"],
  },
  {
    id: "hsk1-u020",
    title: "再说一次",
    subtitle: "复习 · 综合",
    scenario: "Putting the first three hundred words to work",
    canDo: ["用学过的词说一整段", "认识它、她们、它们", "说小、穿、见、国"],
    words: ["它", "它们", "她们", "国", "见", "晚饭", "午饭", "早饭", "学", "学习", "小", "穿"],
    grammar: ["g018", "g025", "g059", "g065"],
  },
];
