/**
 * The authored HSK 2 syllabus: twenty units in teaching order.
 *
 * Band 1 got this treatment first (`syllabus-band1.ts`): the spine used to
 * chunk words alphabetically by pinyin, which is how a beginner met 爱/八/爸爸
 * in unit 1 and 我 in unit 15. Band 2 was still chunked that way, so a dialogue
 * about buying a ticket said 你什么时候去 before 时 was taught (unit 13), a
 * taxi line said 我们走吧 before 走 (unit 20), and a compliment said 我最喜欢
 * before 最 (unit 20). The measurement called that debt; this file pays it.
 *
 * The rule is the same one Band 1 is measured against: each unit's authored
 * dialogue must be readable by the end of that unit. A word moves only when an
 * already-authored dialogue needs it before its teaching point, and it moves to
 * the earliest unit whose scene exercises it naturally. Nothing is added and
 * nothing is removed: the twenty units partition the same 199 band-2 rows
 * exactly once (198 distinct hanzi, because 花 is taught twice — "to spend" and
 * "flower" — and both senses have their own row).
 *
 * The order is the order a teacher would use: meet the class, sit an exam, talk
 * about time, weather, hobbies, health, home, then use direction and movement
 * words in the scenes that need them, buy things, eat, visit family, make a
 * phone call, give an opinion, and finish with the small particles (得/地/着/
 * 正) that a beginner can only use once there are verbs to attach them to.
 *
 * Sizes are 8-12 rather than a flat ten for the same reason Band 1's are 12-18:
 * a scene needs the words its conversation needs, and a scene that does not
 * need a word should not own it for the sake of a rectangle.
 *
 * `grammar` is intentionally omitted. Band 2's grammar sequence is unchanged by
 * this resequencing; the spine keeps slicing the 78 band-2 grammar points in
 * source order, exactly as it did before, so this file changes words and scenes
 * only. (Band 1's grammar is authored because its unit order was rewritten as a
 * whole; mixing the two would silently move grammar points.)
 */

import type { SyllabusUnit } from "./syllabus-band1";

export const BAND2_SYLLABUS: Omit<SyllabusUnit, "grammar">[] = [
  {
    id: "hsk2-u001",
    title: "新来的同学",
    subtitle: "介绍 · 姓名",
    scenario: "First day of term: a classmate helps a new student find his class",
    canDo: ["说自己的姓名", "问对方在哪个班", "介绍别人", "说「不错」和「帮忙」"],
    // 姓名/姓/名 are the first thing a registration form asks. 位 and 介绍 come
    // with introducing a teacher, and 本子/词 because the new student is looking
    // at a notebook and a word he cannot read.
    words: [
      "班", "介绍", "姓", "姓名", "名", "位", "不错", "词", "本子", "帮", "帮忙",
    ],
  },
  {
    id: "hsk2-u002",
    title: "快开学了",
    subtitle: "学校 · 考试",
    scenario: "Before term starts: an exam, a borrowed pen, and a forgotten bag",
    canDo: ["说开学和考试", "说准备和忘", "说教室和书包", "说「我教你」"],
    words: [
      "教室", "教", "考试", "考", "开学", "准备", "忘", "笔", "书包", "题",
    ],
  },
  {
    id: "hsk2-u003",
    title: "这周几次课",
    subtitle: "时间 · 次数",
    scenario: "Comparing timetables: how many lessons, how long, and when",
    canDo: ["说这周、每节课", "说几次", "说已经、快要", "说开始和完"],
    // 时 is here because 什么时候 is the question the rest of the band asks;
    // 已经/快/快要/一会儿 are the time words the later scenes rely on. Keeping
    // them in units 13 and 20 is what made the ticket dialogue unreadable.
    words: [
      "周", "每", "次", "时", "已经", "快", "快要", "开始", "完", "一会儿", "经常", "有时",
    ],
  },
  {
    id: "hsk2-u004",
    title: "今天天晴",
    subtitle: "天气 · 颜色",
    scenario: "Looking out of the window: weather, colours, a bird, and a drawing",
    canDo: ["说晴和阴", "说颜色的词", "说花和鸟", "说画和飞"],
    words: [
      "晴", "阴", "颜色", "红色", "绿色", "黑色", "白色", "花#2", "鸟", "飞", "画",
    ],
  },
  {
    id: "hsk2-u005",
    title: "你的爱好是什么",
    subtitle: "爱好 · 运动",
    scenario: "Two friends compare what they do for fun",
    canDo: ["说爱好", "说篮球、足球、打球", "说跑步、游泳", "说运动、跳舞"],
    // 打 is the verb of the scene (打球, 打篮球) and the band's phone scene reuses
    // it as 打电话; teaching it here is where the learner first needs it.
    words: [
      "爱好", "篮球", "足球", "球", "打", "跑", "跑步", "游泳", "游", "跳舞", "运动", "踢",
    ],
  },
  {
    id: "hsk2-u006",
    title: "你身体不舒服吗",
    subtitle: "身体 · 看病",
    scenario: "A headache, a washroom, and a trip to the pharmacy",
    canDo: ["说头疼、眼睛疼", "说累和休息", "说洗手间", "说药店和药"],
    words: [
      "身体", "累", "疼", "药", "药店", "洗", "洗手间", "眼睛", "头", "手",
    ],
  },
  {
    id: "hsk2-u007",
    title: "你家真舒服",
    subtitle: "家 · 房间",
    scenario: "Arriving late at a friend's flat",
    canDo: ["说不好意思", "说门和门口", "说几楼", "说这间、里面、外面"],
    words: [
      "床", "门", "门口", "楼", "间", "舒服", "里面", "外面", "不好意思",
    ],
  },
  {
    id: "hsk2-u008",
    title: "在桌子上面",
    subtitle: "方位 · 远近",
    scenario: "Looking for a book and a pen, then asking how far the station is",
    canDo: ["说上面、下面、前面、后面", "说旁边、左边、右边", "说离和远", "问左边还是右边"],
    // 还是 is the word this scene asks its question with (左边还是右边？) and the
    // one a learner needs the moment there are two things to choose between.
    // It sat in unit 18 with the 因为/所以 connectors; by then the band had
    // already used it ten units earlier.
    words: [
      "上面", "下面", "前面", "后面", "旁边", "左边", "右边", "左", "右", "离", "远", "还是",
    ],
  },
  {
    id: "hsk2-u009",
    title: "去车站怎么走",
    subtitle: "问路 · 走路",
    scenario: "Asking the way to the station on foot",
    canDo: ["说从这儿往前走", "说路上", "说近和远", "说走路、出门"],
    // 走 used to be unit 20, which is why three dialogues said 我们走吧 before
    // the band taught it. It belongs with the first walking scene.
    words: [
      "从", "往", "路", "路上", "车站", "站", "走", "走路", "近", "出门",
    ],
  },
  {
    id: "hsk2-u010",
    title: "去机场",
    subtitle: "交通 · 旅行",
    scenario: "Choosing between the subway, the bus and a taxi to the airport",
    canDo: ["说地铁、公交车、打车", "说快和慢", "说机场、机票、票", "说旅游、酒店、出国"],
    // 票 was unit 12 and 机场/机票/酒店/旅游 were scattered; a travel scene needs
    // them together, and the later ticket and hotel scenes reuse them.
    words: [
      "地铁", "公交车", "打车", "慢", "机场", "机票", "票", "旅游", "酒店", "出国", "外国",
    ],
  },
  {
    id: "hsk2-u011",
    title: "这个商场真大",
    subtitle: "买东西 · 比较",
    scenario: "Buying trousers in a mall and comparing two bags",
    canDo: ["说这条裤子、那个包", "用「比」比较", "说最贵", "说花多少钱、一万块"],
    words: [
      "商场", "裤子", "包", "条", "比", "最", "花", "万", "门票",
    ],
  },
  {
    id: "hsk2-u012",
    title: "这个饭馆不错",
    subtitle: "饭馆 · 点菜",
    scenario: "Ordering noodles, fish, meat and tea in a small restaurant",
    canDo: ["说面、肉、鱼", "说红茶、绿茶、奶茶、咖啡", "说点菜", "说饭馆"],
    words: [
      "面", "咖啡", "奶茶", "红茶", "绿茶", "饭馆", "点#2", "肉", "鱼",
    ],
  },
  {
    id: "hsk2-u013",
    title: "奶奶的生日",
    subtitle: "家人 · 生日",
    scenario: "A birthday visit: who the children are and what was given",
    canDo: ["说妻子、丈夫", "说爷爷、奶奶", "说男孩儿、女孩儿、小孩儿", "说生日和送"],
    words: [
      "妻子", "丈夫", "奶奶", "爷爷", "小孩儿", "男孩儿", "女孩儿", "生日", "送", "快乐",
    ],
  },
  {
    id: "hsk2-u014",
    title: "别忘了打电话",
    subtitle: "电话 · 网络",
    scenario: "Making a call, remembering a favour, and buying online",
    canDo: ["说记得和忘", "说告诉和事情", "说上网、网上", "说可能和希望"],
    words: [
      "告诉", "记得", "事情", "上网", "网上", "可能", "希望", "为什么", "自己",
    ],
  },
  {
    id: "hsk2-u015",
    title: "这个电影有意思",
    subtitle: "评价 · 看法",
    scenario: "Two friends disagree about a film without falling out",
    canDo: ["说有意思、没意思", "说笑", "说这么、那么、这样、那样", "用「啊」表示惊讶"],
    words: [
      "意思", "有意思", "没意思", "笑", "那么", "这么", "那样", "这样", "啊",
    ],
  },
  {
    id: "hsk2-u016",
    title: "他出去了",
    subtitle: "进出 · 趋向",
    scenario: "Knocking on an office door: out, back, in, and over",
    canDo: ["说进来、进去", "说出、出去", "说回来、回去", "说过来"],
    words: [
      "进", "进来", "进去", "出", "出来", "出去", "回来", "回去", "过", "过来",
    ],
  },
  {
    id: "hsk2-u017",
    title: "你上来吧",
    subtitle: "上下 · 身高",
    scenario: "Climbing to a friend's eighth-floor flat and meeting his tall brother",
    canDo: ["说上来、上去", "说下来、下去", "说过去、起来", "说个子和高"],
    words: [
      "过去", "起来", "上来", "上去", "下来", "下去", "高", "个子", "长",
    ],
  },
  {
    id: "hsk2-u018",
    title: "那就打车吧",
    subtitle: "计划 · 转折",
    scenario: "Making evening plans in the rain and changing them",
    canDo: ["说一起、跟", "用「因为……所以……」", "用「虽然……但是……」", "说别、就"],
    // 还是 moved to unit 8, where the locating dialogue asks 左边还是右边. What
    // is left here is the connector set that makes an argument.
    words: [
      "一起", "跟", "就", "因为", "所以", "虽然", "但是", "但", "别",
    ],
  },
  {
    id: "hsk2-u019",
    title: "我的手表坏了",
    subtitle: "修理 · 动作",
    scenario: "A stopped watch, a screwdriver, and a warning not to touch it",
    canDo: ["说坏了、不动了", "说打开和拿", "说懂和错", "说让我看看"],
    words: [
      "等", "让", "拿", "打开", "懂", "动", "坏", "手表", "错",
    ],
  },
  {
    id: "hsk2-u020",
    title: "小时候",
    subtitle: "回忆 · 过年",
    scenario: "Recalling childhood, New Year, and the smell of a mother's cooking",
    canDo: ["说小时候、从小", "说高中", "说过年", "用「正……着」和「得、地」"],
    words: [
      "从小", "小时候", "过年", "高中", "得", "地", "着", "正",
    ],
  },
];
