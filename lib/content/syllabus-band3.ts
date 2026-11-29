/**
 * The authored HSK 3 syllabus: twenty units in teaching order.
 *
 * Bands 1 and 2 got this treatment first (`syllabus-band1.ts` and
 * `syllabus-band2.ts`): the spine used to chunk words alphabetically by
 * pinyin, which is how a beginner met 阿姨/矮/爱人 in unit 1 and 只有/只要 in
 * unit 20. Band 3 was still chunked that way, so an early dialogue could need
 * 用 (taught in unit 18), 先 (unit 16) or 需要 (unit 17) before the learner had
 * met them. This file pays that debt with the same rule Band 1 and Band 2 are
 * measured against.
 *
 * ## The rule
 *
 * Each unit's authored dialogue must be readable by the end of that unit, using
 * the vocabulary of that unit and every earlier unit (plus bands 1 and 2). A
 * word moves only when a dialogue needs it before its teaching point, and it
 * moves to the earliest unit whose scene exercises it naturally.
 *
 * ## What the order does
 *
 * The order follows a learner's life rather than the alphabet: move into a
 * flat, get a week's schedule, start work, start term, sit an exam, eat, buy
 * clothes, travel across town, ask directions, talk about the seasons, see a
 * doctor, describe people, catch up with friends, celebrate New Year, use a
 * phone, leave on a trip, show a hobby, argue about a film, visit a zoo, and
 * finish by talking about the future. Function words land inside the scene
 * that needs them: 比较 with 安静 (unit 1), 把 and 用 in the office (unit 3),
 * 先/才/马上 with a daily schedule (unit 2), 如果/而且/被 in opinions (unit
 * 18). Nothing is added and nothing is removed: the twenty units partition the
 * same 494 band-3 rows.
 *
 * Three of those rows — 过去, 会 and 站 — are headwords the vendor list repeats
 * from bands 1 and 2. They stay in the band because they are rows of the band's
 * own list, but they are placed in scenes that reuse them (time, the office,
 * the station) and are not taught as new. Dropping them would change the
 * band's claimed 494-word total without changing what a learner has to learn.
 *
 * Sizes are 17-32 rather than a flat 25: a scene owns the words its
 * conversation needs, and a scene that does not need a word should not hold it
 * for the sake of a rectangle.
 *
 * `grammar` is intentionally omitted. Band 3's grammar sequence is unchanged
 * by this resequencing; the spine keeps slicing the 96 band-3 grammar points in
 * source order, exactly as it did before, so this file changes words and scenes
 * only.
 */

import type { SyllabusUnit } from "./syllabus-band1";

export const BAND3_SYLLABUS: Omit<SyllabusUnit, "grammar">[] = [
  {
    id: "hsk3-u001",
    title: "搬进新家",
    subtitle: "搬家 · 新房子",
    scenario: "Moving day: a neighbour helps with the last boxes",
    canDo: ["说搬家和新家", "说楼层和电梯", "说附近方不方便", "说打扫和放东西"],
    // 房子和小区是第一个生活场景。搬家、电梯、打扫、冰箱、洗衣机一起出现，因为一次搬家会说到它们。
    words: [
      "安静", "搬", "搬家", "比较", "冰箱", "层", "打扫", "灯",
      "电", "电梯", "方便", "房子", "放", "附近", "环境",
      "空调", "邻居", "楼梯", "扫", "沙发", "卫生间", "洗衣机",
      "小区", "脏",
    ],
  },
  {
    id: "hsk3-u002",
    title: "时间和日子",
    subtitle: "时间 · 日子",
    scenario: "Comparing a normal week with a holiday week",
    canDo: ["说平时和常常", "说刚才和马上", "说周末和放假", "说大概什么时候"],
    // 时间词决定一个人能不能听懂安排。平时、常常、刚才、马上、周末、放假先到位，后面每个场景都能用。
    words: [
      "半天", "不久", "才", "差不多", "常", "常常", "大概", "放假",
      "刚", "刚才", "刚刚", "后来", "后年", "后天", "久", "刻",
      "马上", "平时", "前年", "前天", "然后", "习惯", "先", "一定",
      "一直", "周末", "总",
    ],
  },
  {
    id: "hsk3-u003",
    title: "在办公室",
    subtitle: "工作 · 请假",
    scenario: "Asking a manager for an afternoon off",
    canDo: ["请假和休假", "说会议、同事、经理", "说完成和要求", "用「把」说先做什么"],
    // 办公室是成年人最常说话的地方。请假、会议、同事、完成、要求在这里出现，「把」句和「用」也第一次有用处。
    words: [
      "把", "办", "办法", "办公室", "必须", "不用", "方法", "服务",
      "该", "工作日", "会#2", "会议", "结束", "经理", "开会",
      "客人", "请假", "室", "同事", "同意", "完成", "休假", "需要",
      "要求", "应该", "用", "员", "愿意", "重要", "主要",
    ],
  },
  {
    id: "hsk3-u004",
    title: "开学第一天",
    subtitle: "学校 · 上课",
    scenario: "The first day of term: a late student and a borrowed textbook",
    canDo: ["说班级和年级", "说迟到和课本", "说讲、读、回答", "说图书馆和作业"],
    // 开学第一天的对话需要班级、年级、迟到、课本、讲、读、回答和图书馆。
    words: [
      "班级", "笔记", "笔记本", "遍", "迟到", "初中", "段", "对话",
      "放学", "复习", "黑板", "回答", "讲", "句", "课本", "课文",
      "练", "练习", "男生", "年级", "女生", "铅笔", "图书馆", "校园",
      "校长", "学期", "作业",
    ],
  },
  {
    id: "hsk3-u005",
    title: "考完以后",
    subtitle: "成绩 · 学习",
    scenario: "Two classmates compare exam results and what was hard",
    canDo: ["说成绩和水平", "说难和容易", "说明白、清楚", "说努力和认真"],
    // 考试以后谈成绩、难题、清楚不清楚，正好练形容学习的词。
    words: [
      "差", "常用", "成绩", "词典", "聪明", "懂得", "记", "简单",
      "句子", "了解", "明白", "难", "难题", "努力", "认得",
      "认真", "容易", "数学", "水平", "提高", "外语", "忘记", "页",
      "字典",
    ],
  },
  {
    id: "hsk3-u006",
    title: "点菜",
    subtitle: "饭馆 · 饮食",
    scenario: "Ordering dinner: fish, rice, a cold beer, and a fresh watermelon",
    canDo: ["看菜单点菜", "说饿、饱、渴", "说米饭、西瓜、饮料", "说一瓶、一碗、一斤"],
    // 点菜是HSK3最实用的一场对话。菜单、尝、饿、饱、渴、碗、盘子、勺子一次到位。
    words: [
      "饱", "冰激凌", "菜单", "尝", "蛋糕", "饿", "方便面", "公斤",
      "加", "斤", "酒", "渴", "筷子", "矿泉水", "米", "盘子",
      "啤酒", "瓶子", "勺子", "糖", "甜", "外卖", "碗", "西瓜",
      "香蕉", "新鲜", "饮料",
    ],
  },
  {
    id: "hsk3-u007",
    title: "买衣服",
    subtitle: "购物 · 颜色",
    scenario: "Trying on a shirt and paying by card",
    canDo: ["说衬衫、裙子、大衣", "说大小和合适", "说黄色、蓝色", "说换和试"],
    // 衣服和颜色一起教，买衣服时自然会用到大小、合适、试、换和卡。
    words: [
      "别的", "衬衫", "除了", "大小", "大衣", "短", "短裤", "合适",
      "换", "黄色", "旧", "卡", "蓝", "礼物", "满意", "裙子",
      "上衣", "试", "收", "收到", "双", "鞋", "信用卡", "选择",
      "一共", "银行", "银行卡", "有名", "张", "纸",
    ],
  },
  {
    id: "hsk3-u008",
    title: "出门坐车",
    subtitle: "交通 · 路上",
    scenario: "Late for a meeting: buses, bikes, and a traffic light",
    canDo: ["说高铁、汽车、自行车", "说司机和站", "说路口和红绿灯", "说注意安全"],
    // 出门就会迟到。高铁、汽车、自行车、司机、路口、红绿灯在这一场里都是真实的路况。
    words: [
      "安全", "船", "地图", "高铁", "红绿灯", "急", "检票", "街",
      "辆", "路边", "路口", "怕", "骑", "起飞", "汽车",
      "司机", "晚点", "小心", "站#2", "着急", "注意", "自行车",
    ],
  },
  {
    id: "hsk3-u009",
    title: "问路",
    subtitle: "方向 · 城市",
    scenario: "Asking the way to the station in a strange city",
    canDo: ["说东南西北", "说往北走、往东走", "说左边、右边、中间", "说地方和城市"],
    // 方向词必须成组出现，否则「往北走」无法解释。东南西北和中间、一边在这一课落地。
    words: [
      "北", "北方", "城市", "到处", "地点", "地方", "东", "东北",
      "东方", "东南", "方向", "好多", "角", "经过", "离开", "马路",
      "面前", "南", "南方", "身边", "市", "西", "西北", "西方", "西南",
      "向", "一边", "以上", "以外", "以下", "怎样", "中", "中间",
    ],
  },
  {
    id: "hsk3-u010",
    title: "四季",
    subtitle: "天气 · 季节",
    scenario: "Talking about the best season and the weather at home",
    canDo: ["说春夏秋冬", "说风、雨、雪", "说凉快和热", "说海边和山上"],
    // 四季、风、海、山、太阳、月亮是同一场天气谈话里的词。
    words: [
      "冰", "春天", "冬天", "风", "刮", "海", "河", "季",
      "季节", "凉快", "秋天", "伞", "山", "四季", "太阳", "夏天",
      "雨衣", "月亮",
    ],
  },
  {
    id: "hsk3-u011",
    title: "看病和运动",
    subtitle: "身体 · 运动",
    scenario: "A fever, a check-up, and the match you cannot play",
    canDo: ["说发烧和感冒", "说检查身体", "说牙和牙刷", "说比赛和锻炼"],
    // 病人、发烧、检查、牙、牙刷加上比赛、球场、锻炼：医生和教练说的是同一套身体词。
    words: [
      "比赛", "病人", "不行", "出院", "得到", "得分", "锻炼", "耳朵",
      "发烧", "感冒", "公园", "坚持", "检查", "健康", "脚", "球场",
      "刷", "体育", "体育馆", "跳", "腿", "网球", "洗澡", "牙",
      "牙刷", "羽毛球", "运动会", "运动员", "怎么办", "照顾", "住院", "嘴",
    ],
  },
  {
    id: "hsk3-u012",
    title: "人的样子",
    subtitle: "长相 · 心情",
    scenario: "Two friends talk about a sister and why she is upset",
    canDo: ["说高、矮、胖、瘦", "说头发和脸", "说开心和难过", "说年轻和老人"],
    // 形容一个人要有高矮胖瘦、头发、脸，也要有开心和难过。
    words: [
      "矮", "感到", "开心", "可爱", "哭", "老", "老人", "脸",
      "男人", "难过", "难看", "难听", "年轻", "女人", "胖", "身高",
      "生气", "受", "受到", "瘦", "头发", "心里", "一般", "一样",
    ],
  },
  {
    id: "hsk3-u013",
    title: "老朋友",
    subtitle: "朋友 · 家人",
    scenario: "Old friends meet and catch up on a wedding",
    canDo: ["说很久不见", "说爱人和结婚", "说叔叔、阿姨、姐妹", "说担心和放心"],
    // 老朋友见面会问到爱人、结婚、叔叔阿姨和姐妹，也会说担心和放心。
    words: [
      "阿姨", "爱人", "帮助", "别人", "不见", "大人", "担心", "当然",
      "放心", "夫妻", "干", "关系", "关心", "机会", "见面", "姐妹", "聊",
      "聊天儿", "名单", "其他", "生活", "叔叔", "结婚", "屋子", "遇到", "遇见",
    ],
  },
  {
    id: "hsk3-u014",
    title: "过年过节",
    subtitle: "节日 · 文化",
    scenario: "New Year at a friend's home: a show, guests, and no gifts needed",
    canDo: ["说新年和过节", "说节目和晚会", "说做客和请客", "说文化和世界"],
    // 过节、节日、节目、晚会、表演在同一场新年聚会里出现。
    words: [
      "参加", "国家", "过节", "好久", "欢迎", "节", "节目", "节日",
      "语言", "请客", "热情", "世界", "晚会", "文化", "新年", "一块儿",
      "咱们", "做客",
    ],
  },
  {
    id: "hsk3-u015",
    title: "电话和网络",
    subtitle: "消息 · 联系",
    scenario: "Sending a news link to an email address before the phone dies",
    canDo: ["说新闻和报纸", "说网站和邮件", "说号码和关机", "说发和收到"],
    // 新闻、网站、邮件、号码、关机是一场真实的电话和网络对话。
    words: [
      "报纸", "查", "电子书", "耳机", "发", "封", "根据", "关",
      "关机", "关于", "关注", "号码", "几乎", "接", "开机", "清楚",
      "听说", "网站", "新闻", "信", "邮件", "邮箱",
    ],
  },
  {
    id: "hsk3-u016",
    title: "去外地",
    subtitle: "旅行 · 行李",
    scenario: "Planning a trip with a foreign classmate",
    canDo: ["说假期和外地", "说行李和箱子", "说护照和机票", "说出发和丢东西"],
    // 出门旅行要带行李、箱子、护照，也要说出发、外地和丢东西；住宾馆要看干净不干净。
    words: [
      "宾馆", "出发", "带", "丢", "分开", "干净", "护照", "假期", "借",
      "来自", "留学", "留学生", "起", "外地", "箱子", "行", "行李",
      "选", "游客", "最好",
    ],
  },
  {
    id: "hsk3-u017",
    title: "我的爱好",
    subtitle: "爱好 · 艺术",
    scenario: "Showing photos and talking about music and games",
    canDo: ["说兴趣和喜爱", "说拍照和照片", "说音乐和游戏", "说画家和名人"],
    // 爱好课要有东西可看：相机、照片、音乐、游戏、画家和名人。
    words: [
      "表演", "感兴趣", "故事", "画家", "历史", "名人", "拍照", "声",
      "声音", "喜爱", "相机", "兴趣", "音乐", "游戏", "照", "照片",
      "照相",
    ],
  },
  {
    id: "hsk3-u018",
    title: "你怎么看",
    subtitle: "看法 · 理由",
    scenario: "Two friends disagree about a film and recommend a book",
    canDo: ["说认为和相信", "说不同和一样", "用「不但……而且……」", "用「如果……的话」"],
    // 表达看法需要认为、相信、不同、而且、如果……的话。「被」也在这里第一次出现。
    words: [
      "被", "比如", "不但", "不同", "的话", "而且", "更", "或",
      "或者", "极", "解决", "看来", "可", "可是", "其实", "奇怪",
      "认为", "如果", "特别", "挺", "为", "为了", "相信", "以为",
      "影响", "有关", "有用", "越", "只能", "只是", "只要", "只有",
    ],
  },
  {
    id: "hsk3-u019",
    title: "动物和自然",
    subtitle: "动物 · 自然",
    scenario: "A weekend at the zoo and the garden next door",
    canDo: ["说动物和大熊猫", "说花园、草地、树", "说养和害怕", "说开花和春天"],
    // 动物、植物和养动物是同一场周末对话：动物园、大熊猫、花园、草地、树。
    words: [
      "草", "草地", "常见", "大熊猫", "动物", "动物园", "害怕", "花园",
      "鸡", "开花", "马", "毛", "牛", "爬", "树", "羊",
      "养", "园", "种", "子",
    ],
  },
  {
    id: "hsk3-u020",
    title: "以后的生活",
    subtitle: "变化 · 将来",
    scenario: "What comes after graduation, and how the city has changed",
    canDo: ["说以后和以前", "说打算和决定", "说变化和变成", "说发现和最近"],
    // 最后一个单元把时间拉长：以后、以前、最近、变化、变成、打算和决定。
    words: [
      "变", "变成", "变化", "出生", "打算", "发生", "发现", "发展", "总是",
      "过去#2", "好像", "决定", "突然", "像", "以后", "以前", "又",
      "直到", "终于", "最后", "最近",
    ],
  },
];
