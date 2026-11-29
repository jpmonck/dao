/**
 * The authored HSK 1 syllabus: twenty units in teaching order.
 *
 * The spine used to be chunked alphabetically by pinyin, which is how a
 * beginner ended up with 爱/八/爸爸/吧/白天 in unit 1 and 我 in unit 15. Every
 * word was in the course; the order made the first month unusable.
 *
 * This file is the fix, and it is deliberately hand-written rather than scored.
 * A frequency sort would put 的 and 了 first, which is correct for a corpus and
 * useless for a person: function words are learned inside sentences, not as
 * cards. What follows is the order a teacher would use — greet, be polite,
 * count, tell the time, name your family, order food, buy things, find places,
 * get around, talk about study, say what you like, ask for things, describe
 * your room, say you are ill, give a date, point at things, describe your day,
 * then the little words that hold sentences together.
 *
 * Two invariants are checked in `lib/content/syllabus.test.ts`:
 *
 *   - every unit is exactly `BAND_UNIT_SIZE[1]` words, and the twenty units
 *     partition the 300 band-1 words exactly once;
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
    // 好 belongs in the first unit because 很好 is the first sentence a learner
    // can build; 谢谢 and 他/她 come in unit 2, once there is something to thank
    // someone for and a second person to talk about.
    words: ["你好", "我", "你", "您", "是", "不", "吗", "好", "很", "名字", "叫", "什么", "老师", "学生", "再见"],
    grammar: ["g009", "g035", "g047", "g052"],
  },
  {
    id: "hsk1-u002",
    title: "谢谢您",
    subtitle: "礼貌 · 称呼",
    scenario: "Being polite: thanks, apology, and asking nicely",
    canDo: ["道谢和道歉", "用请提出请求", "称呼老师和同学"],
    words: [
      "谢谢", "不客气", "对不起", "没关系", "请", "请问", "他", "她", "们", "我们",
      "你们", "他们", "大家", "同学", "朋友", "有",
    ],
    grammar: ["g002", "g024", "g030", "g053"],
  },
  {
    id: "hsk1-u003",
    title: "一二三四五",
    subtitle: "数字 · 数量",
    scenario: "Counting: prices, ages, and how many",
    canDo: ["数到一千", "问多少钱、多少个", "说出自己的年龄"],
    words: ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "零", "百", "千", "几", "多少"],
    grammar: ["g011", "g032", "g048", "g049"],
  },
  {
    id: "hsk1-u004",
    title: "现在几点",
    subtitle: "时间 · 一天",
    scenario: "Saying what time it is and when something happens",
    canDo: ["说出现在几点", "说出今天、明天、昨天", "说早上、下午、晚上"],
    words: [
      "今天", "明天", "昨天", "早上", "上午", "中午", "下午", "晚上", "现在", "时候",
      "时间", "点", "分", "分钟", "半",
    ],
    grammar: ["g014", "g036", "g040", "g070"],
  },
  {
    id: "hsk1-u005",
    title: "我家有爸爸、妈妈",
    subtitle: "家庭 · 人",
    scenario: "Introducing your family",
    canDo: ["说出家里有谁", "说哥哥、姐姐、弟弟、妹妹", "说男孩女孩"],
    words: [
      "爸爸", "妈妈", "哥哥", "姐姐", "弟弟", "妹妹", "儿子", "女儿", "孩子", "家人",
      "家", "男", "女", "先生", "女士",
    ],
    grammar: ["g001", "g012", "g039"],
  },
  {
    id: "hsk1-u006",
    title: "你吃什么",
    subtitle: "饮食 · 食物",
    scenario: "At the table: what to eat and drink",
    canDo: ["点吃的和喝的", "说米饭、面条、包子", "说水果和菜"],
    words: ["吃", "喝", "饭", "米饭", "面条儿", "包子", "饺子", "鸡蛋", "菜", "茶", "水", "牛奶", "水果", "苹果", "面包"],
    grammar: ["g013", "g031", "g055"],
  },
  {
    id: "hsk1-u007",
    title: "多少钱",
    subtitle: "买东西 · 钱",
    scenario: "Buying something in a shop",
    canDo: ["问多少钱", "说贵和便宜", "买杯子和衣服"],
    words: ["买", "卖", "钱", "元", "块", "便宜", "贵", "商店", "超市", "东西", "杯子", "衣服", "两", "要", "个"],
    grammar: ["g005", "g058", "g067"],
  },
  {
    id: "hsk1-u008",
    title: "在哪儿",
    subtitle: "地方 · 问路",
    scenario: "Finding a place in town",
    canDo: ["问学校、医院在哪儿", "说这儿、那儿", "说饭店和书店"],
    words: [
      "学校", "大学", "中学", "在", "饭店", "书店", "医院", "电影院", "店", "公司",
      "中国", "房间", "这儿", "那儿", "哪儿",
    ],
    grammar: ["g033", "g034", "g054"],
  },
  {
    id: "hsk1-u009",
    title: "你坐车吗",
    subtitle: "交通 · 上下班",
    scenario: "Getting around: bus, taxi, and the way to work",
    canDo: ["说坐车、坐飞机", "说上班和下班", "说去、来、回"],
    words: ["去", "来", "回", "到", "坐", "车", "出租车", "火车", "飞机", "开", "开车", "上班", "下班", "上学", "住"],
    grammar: ["g007", "g042", "g057"],
  },
  {
    id: "hsk1-u010",
    title: "现在上课",
    subtitle: "学习 · 语言",
    scenario: "In class: books, characters, and saying it out loud",
    canDo: ["说上课、下课", "说读、写、听、说", "说汉字和汉语"],
    words: ["课", "上课", "下课", "读", "读书", "写", "字", "汉字", "汉语", "中文", "听", "说", "说话", "书", "看"],
    grammar: ["g028", "g038", "g041"],
  },
  {
    id: "hsk1-u011",
    title: "我喜欢",
    subtitle: "喜好 · 评价",
    scenario: "Saying what you like and what you think of it",
    canDo: ["说喜欢和爱", "说好吃、好看、好听", "说太好了、真漂亮"],
    words: [
      "喜欢", "爱", "觉得", "想", "高兴", "漂亮", "好看", "好听", "好吃", "好玩儿",
      "真", "太", "非常", "有点儿", "怎么样",
    ],
    grammar: ["g008", "g015", "g043", "g051"],
  },
  {
    id: "hsk1-u012",
    title: "会不会",
    subtitle: "能力 · 请求",
    scenario: "Saying what you can do and asking for help",
    canDo: ["说会、能、可以", "说认识和不认识", "请别人再说一下"],
    words: ["会", "能", "可以", "知道", "认识", "看见", "听见", "找", "问", "问题", "喂", "一下", "再", "给", "和"],
    grammar: ["g004", "g006", "g022", "g027"],
  },
  {
    id: "hsk1-u013",
    title: "在家里",
    subtitle: "房间 · 方位",
    scenario: "In the room: where things are",
    canDo: ["说东西在桌子上", "说前、后、里、外", "说这边和那边"],
    words: ["里", "外", "外边", "前", "后", "上", "下", "边", "这边", "那边", "椅子", "桌子", "电脑", "电视", "电话"],
    grammar: ["g003", "g021", "g037"],
  },
  {
    id: "hsk1-u014",
    title: "今天很冷",
    subtitle: "天气 · 身体",
    scenario: "Not feeling well, and what the weather is doing",
    canDo: ["说冷和热", "说下雨、下雪", "说生病、看病", "说病好了"],
    // 好 belongs here rather than in unit 1 because its first useful use for a
    // beginner is 病好了 — "the illness has passed" — not "good".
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
      "今年", "明年", "去年", "年", "月", "日", "号", "天", "星期", "星期天",
      "星期日", "白天", "晚", "早", "第",
    ],
    grammar: ["g029", "g068", "g069"],
  },
  {
    id: "hsk1-u016",
    title: "这个那个",
    subtitle: "指代 · 选择",
    scenario: "Pointing at things and choosing between them",
    canDo: ["说这个、那个", "说这些、那些", "问哪一个"],
    words: ["这", "那", "这个", "那个", "这些", "那些", "这里", "那里", "有的", "有些", "哪", "哪个", "哪里", "哪些", "谁"],
    grammar: ["g010", "g023", "g044"],
  },
  {
    id: "hsk1-u017",
    title: "我的一天",
    subtitle: "日常 · 作息",
    scenario: "A day: getting up, working, and what you do after",
    canDo: ["说起床和睡觉", "说工作和休息", "说打电话和玩"],
    words: ["起床", "睡觉", "睡", "休息", "工作", "做", "做饭", "玩", "唱", "歌", "打电话", "手机", "小时", "事", "没事"],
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
      "只", "件", "本", "都", "也",
    ],
    grammar: ["g045", "g062", "g066"],
  },
  {
    id: "hsk1-u019",
    title: "的、了、呢、吧",
    subtitle: "虚词 · 语气",
    scenario: "The little words: possession, completion, and tone of voice",
    canDo: ["用「的」说谁的", "用「了」说已经发生", "用「呢」「吧」软化句子", "用「对」「还」接人和接事"],
    words: [
      "的", "了", "呢", "吧", "口", "些", "正在", "不要", "没有", "怎么", "一半", "一些",
      "一点儿", "对", "还",
    ],
    grammar: ["g026", "g050", "g063", "g064"],
  },
  {
    id: "hsk1-u020",
    title: "再说一次",
    subtitle: "复习 · 综合",
    scenario: "Putting the first three hundred words to work",
    canDo: ["用学过的词说一整段", "认识它、她们、它们", "说看电影、几岁、学习"],
    words: [
      "它", "它们", "她们", "国", "见", "人", "晚饭", "午饭", "早饭", "学", "学习", "小",
      "穿", "电影", "岁",
    ],
    grammar: ["g018", "g025", "g059", "g065"],
  },
];
