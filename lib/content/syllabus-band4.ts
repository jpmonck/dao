/**
 * The authored HSK 4 syllabus: twenty-five units in teaching order.
 *
 * The same 994 band-4 rows the spine used to chunk alphabetically, partitioned
 * across twenty-five scenes instead. Nothing is added or removed: a unit's word
 * list is exactly the words its scene teaches, and the learner meets every row
 * once. Shapes and counts live in `content/generated/units.json`.
 *
 * The order is a story, not a frequency list. Units 1-3 are the working week
 * (an interview, an office, a trip); 4-8 are the city, the home, the table, the
 * shops and the clinic; 9-14 are study, media, the countryside, holidays,
 * friends and family; 15-19 turn inward and outward at once (mood, argument,
 * change, art, sport); 20-25 are the business of living (a factory, next year,
 * law, a festival, memory, a summing-up). Function words and connectives land
 * where a scene genuinely needs them: 按/建议 in the office, 对于/不过 in an
 * argument, 即使/无论 in a concession, 却 in a homecoming.
 *
 * Homographs keep their row identity: 生 (unit 14, the family sense) and 生#2
 * (unit 11, the village sense) are separate rows and sit in different units,
 * so the two "be born" recall prompts never compete inside one lesson. 两 and
 * 两#2 are likewise distinct rows.
 *
 * The prompt-collision rule forced two curation moves during authoring:
 * 相互 (u13) and 性 (u15) both shared their leading gloss with a neighbour
 * (互相 "each other", 性格 "nature"), so each moved to unit 25 where its sense
 * is distinct. No other word changed units for the gate.
 *
 * Readability is measured, not assumed: every turn of the matching dialogue is
 * written against units 1..N plus bands 1-3, and `measureBandSequencing(4)`
 * reports 100% at the time of writing.
 */

import type { SyllabusUnit } from "./syllabus-band1";

export const BAND4_SYLLABUS: Omit<SyllabusUnit, "grammar">[] = [
  {
    id: "hsk4-u001",
    title: "求职面试",
    subtitle: "工作 · 面试",
    scenario: "A first-round interview at a trading company",
    canDo: ["说学历和专业", "说经验和能力", "说优点和缺点", "说工作条件"],
    words: [
      "面试", "应聘", "招聘", "报名", "报考", "笔试", "本科", "毕业",
      "毕业生", "硕士", "博士", "研究生", "专业", "学院", "经验", "能力",
      "优点", "缺点", "自信", "紧张", "表现", "印象", "态度", "负责",
      "负责人", "责任", "准时", "标准", "符合", "条件", "适合", "适应",
      "职业", "正式", "通知", "单位", "部门", "办公", "打工", "优秀",
      "专门", "工资", "合格",
    ],
  },
  {
    id: "hsk4-u002",
    title: "在办公室",
    subtitle: "办公 · 安排",
    scenario: "A Monday morning of files, forms and a moved deadline",
    canDo: ["说安排和计划", "说文件和表格", "说提前和推迟", "说讨论和建议"],
    words: [
      "安排", "按", "按照", "保证", "办理", "办事", "文件", "表格",
      "填写", "复印", "打印", "打印机", "资料", "目前", "提前", "推迟",
      "及时", "任务", "进行", "计划", "时间表", "取消", "回复", "提醒",
      "顺序", "接着", "商量", "讨论", "建议", "意见", "提出", "指出",
      "说明", "解释", "原因", "结果", "情况", "申请", "便于", "重",
      "重新", "复杂", "改", "准", "准确", "说明书", "费", "部",
      "部分",
    ],
  },
  {
    id: "hsk4-u003",
    title: "出差路上",
    subtitle: "出差 · 交通",
    scenario: "A delayed flight and a train that still might work",
    canDo: ["说订票和换乘", "说晚点和赶上", "说机场和酒店", "说签证和证件"],
    words: [
      "安检", "背", "背包", "出差", "出行", "错过", "赶上", "赶",
      "赶紧", "赶快", "差点儿", "迟", "登机", "航班", "降落", "转机",
      "换乘", "动车", "高速", "乘", "乘客", "大巴", "售票员", "旅客",
      "旅行", "旅馆", "入住", "签证", "出口", "入口", "大厅", "目的地",
      "前方", "距离", "公里", "公路", "道路", "桥", "十字路口", "顺便",
      "座位", "证", "证件", "身份证", "订", "趟",
    ],
  },
  {
    id: "hsk4-u004",
    title: "城市的方向",
    subtitle: "城市 · 交通",
    scenario: "Finding a parking spot in a city that keeps changing its rules",
    canDo: ["说市区和郊区", "说堵车和停车", "说规定和禁止", "说方向和地方"],
    words: [
      "北部", "城", "市区", "郊区", "区", "东部", "西部", "南部",
      "地址", "周围", "对面", "左右", "公共", "人数", "堵车", "车位",
      "停车", "停车场", "交警", "警察", "危险", "规定", "禁止", "允许",
      "严格", "车速", "加油站", "交通", "电动车", "热闹", "工厂", "法律",
      "卫生", "垃圾", "桶", "塑料", "环保", "污染",
    ],
  },
  {
    id: "hsk4-u005",
    title: "搬进新家",
    subtitle: "住房 · 家务",
    scenario: "A rented flat, a broken window and a landlord in no hurry",
    canDo: ["说房租和家具", "说修理和收拾", "说窗户和钥匙", "说冷暖和阳光"],
    words: [
      "房东", "房租", "出租", "租", "厨房", "客厅", "家具", "窗户",
      "院子", "修理", "修", "好处", "坏处", "底", "底下", "钥匙",
      "毛巾", "纸巾", "牙膏", "镜子", "盒子", "袋子", "挂", "收拾",
      "整理", "满", "厚", "倒", "掉", "擦", "破", "厕所",
      "扔", "推", "脱", "装", "拉", "干活儿", "理发", "弄",
      "台", "阳光", "凉", "暖和", "细", "粗", "乱",
    ],
  },
  {
    id: "hsk4-u006",
    title: "一起吃饭",
    subtitle: "饮食 · 味道",
    scenario: "Dinner with colleagues: what to order and who pays",
    canDo: ["说菜的味道", "说主食和饮料", "说做饭和厨师", "说结账和请客"],
    words: [
      "餐厅", "食堂", "午餐", "晚餐", "早餐", "早晨", "汤", "盐",
      "油", "酸", "咸", "辣", "香", "味", "味道", "食品",
      "食物", "饼干", "馒头", "葡萄", "葡萄酒", "白酒", "果汁", "汽水",
      "酸奶", "巧克力", "零食", "小吃", "快餐", "厨师", "结账", "付",
      "顿", "千克", "克", "苦", "鲜", "烤", "免费", "茶叶",
      "片", "熟", "美食", "闻", "西红柿",
    ],
  },
  {
    id: "hsk4-u007",
    title: "买东西",
    subtitle: "购物 · 付款",
    scenario: "Buying shoes and a coat, and paying by phone",
    canDo: ["说价格和打折", "说质量和牌子", "说付钱和扫码", "说数量和多少"],
    words: [
      "购物", "购买", "顾客", "商品", "货", "价格", "打折", "低价",
      "高价", "零钱", "现金", "支付", "扫码", "快递", "收费", "费用",
      "质量", "牌子", "牌", "取", "数量", "两#2", "倍", "够",
      "估计", "假", "省", "剩", "缺少", "缺", "少量", "少数",
      "排队", "外套", "毛衣", "帽子", "袜子", "皮鞋", "眼镜", "至少",
      "轻", "数字",
    ],
  },
  {
    id: "hsk4-u008",
    title: "身体不舒服",
    subtitle: "健康 · 运动",
    scenario: "A cough, a check-up and the exercise you keep postponing",
    canDo: ["说身体部位", "说咳嗽和受伤", "说检查和打针", "说放松和轻松"],
    words: [
      "健身", "健身房", "体检", "体温", "体重", "年龄", "皮肤", "血",
      "心", "心情", "汗", "胳膊", "鼻子", "肚子", "咳嗽", "打针",
      "受伤", "痛", "头痛", "难受", "严重", "大夫", "护士", "步",
      "动作", "放松", "感觉", "轻松", "力气", "全身", "散步", "抬",
      "躺", "提", "醒", "正常", "困", "烟",
    ],
  },
  {
    id: "hsk4-u009",
    title: "考试周",
    subtitle: "学习 · 考试",
    scenario: "Two students compare revision, marks and what they actually learned",
    canDo: ["说课程和考试", "说分数和试题", "说阅读和写作", "说知识和研究"],
    words: [
      "教育", "教学", "教师", "教授", "课程", "课堂", "学费", "奖学金",
      "高考", "期中", "期末", "期", "分数", "试题", "考生", "阅读",
      "预习", "自习", "自学", "总结", "作文", "语法", "口语", "听力",
      "普通话", "流利", "翻译", "词语", "文字", "文章", "篇", "小说",
      "读者", "功课", "知识", "研究", "例子", "举例", "基础", "基本",
      "基本上", "积累", "分为", "材料", "点名", "入学", "答",
    ],
  },
  {
    id: "hsk4-u010",
    title: "消息和网络",
    subtitle: "媒体 · 网络",
    scenario: "A story spreads from a phone to a newsroom",
    canDo: ["说消息和信息", "说视频和图片", "说搜索和发送", "说广告和网络"],
    words: [
      "科技", "科学", "技术", "互联网", "网友", "视频", "信号", "短信",
      "消息", "信息", "内容", "图片", "图", "拍", "发送", "发出",
      "联系", "交流", "观看", "收听", "电视剧", "记者", "调查", "使用",
      "用来", "用于", "使", "效果", "作用", "有效", "网页", "网址",
      "线上", "线下", "网购", "广告", "广播", "播放", "会员", "密码",
      "查找", "查看", "响", "表示", "表",
    ],
  },
  {
    id: "hsk4-u011",
    title: "乡下一周",
    subtitle: "自然 · 环境",
    scenario: "A week at a grandmother's village, with weather and a river",
    canDo: ["说天气和气温", "说农村和老家", "说树木和动物", "说污染和环保"],
    words: [
      "温度", "气温", "气候", "摄氏度", "零下", "低温", "高温", "降温",
      "寒冷", "云", "星星", "夜晚", "地球", "海洋", "江", "森林",
      "树林", "鲜花", "自然", "空气", "土", "叶子", "植物", "老虎",
      "熊", "棵", "吹", "落", "流", "深", "远离", "节约",
      "减少", "保护", "气", "通", "吸", "村", "农村", "老家",
      "家乡", "生#2",
    ],
  },
  {
    id: "hsk4-u012",
    title: "假期旅行",
    subtitle: "旅行 · 风景",
    scenario: "A holiday trip with a guide, a camera and too many plans",
    canDo: ["说景点和风景", "说导游和参观", "说假期和外出", "说亚洲和国籍"],
    words: [
      "参观", "度假", "寒假", "暑假", "景点", "景区", "景色", "风景",
      "美景", "美丽", "丰富", "各地", "导游", "游玩", "亚洲", "国籍",
      "活动", "待", "外出", "逛", "路过", "乘坐", "窗",
    ],
  },
  {
    id: "hsk4-u013",
    title: "朋友之间",
    subtitle: "社交 · 邀请",
    scenario: "An invitation, an apology and a friend who says no",
    canDo: ["说邀请和聚会", "说道歉和原谅", "说客气和礼貌", "说答应和拒绝"],
    words: [
      "抱歉", "答应", "道歉", "打扰", "打招呼", "点头", "对方", "各位",
      "鼓励", "加入", "举办", "举行", "拒绝", "聚", "聚餐", "聚会",
      "开玩笑", "客气", "礼貌", "麻烦", "敲", "上门", "师傅", "笑话",
      "邀请", "原谅", "约会", "主意", "指", "座", "嗯", "互相",
      "友好", "友情", "友谊", "接受", "误会", "回信", "陪", "转发",
      "支持", "小组",
    ],
  },
  {
    id: "hsk4-u014",
    title: "一家人",
    subtitle: "家庭 · 关系",
    scenario: "A family dinner where everyone asks about everyone",
    canDo: ["说父母和子女", "说年龄和性别", "说亲戚和兄弟", "说爱情和浪漫"],
    words: [
      "爱情", "抱", "儿童", "父母", "父女", "父亲", "父子", "感情",
      "姑娘", "家庭", "家长", "老年", "零花钱", "浪漫", "母亲", "母女",
      "母子", "男士", "男性", "女性", "亲戚", "少年", "生", "孙女",
      "孙子", "性别", "兄弟", "中年", "小伙子",
    ],
  },
  {
    id: "hsk4-u015",
    title: "心情不好",
    subtitle: "心情 · 性格",
    scenario: "A hard week, a bad temper and a friend who listens",
    canDo: ["说高兴和伤心", "说性格和脾气", "说压力和失望", "说勇敢和信心"],
    words: [
      "笨", "表扬", "不满", "猜", "吃惊", "诚实", "粗心", "得意",
      "多么", "烦", "烦恼", "敢", "感", "感受", "故意", "害羞",
      "活泼", "积极", "激动", "骄傲", "冷静", "懒", "老是", "厉害",
      "耐心", "内心", "批评", "脾气", "受不了", "失望", "帅", "讨厌",
      "细心", "羡慕", "信心", "兴奋", "幸福", "性格", "幽默", "勇敢",
      "伤心", "无聊", "压力", "样子", "肯定", "十分", "眼前",
    ],
  },
  {
    id: "hsk4-u016",
    title: "你怎么看",
    subtitle: "看法 · 逻辑",
    scenario: "Two colleagues disagree and have to say why",
    canDo: ["说看法和想法", "用「并、而、却」", "用「即使、既然、无论」", "用「因此、于是」"],
    words: [
      "并", "不仅", "不管", "不光", "不过", "不论", "不如", "对于",
      "否则", "各", "各个", "各种", "更加", "即使", "既然", "尽管",
      "竟然", "究竟", "难道", "任何", "确实", "然而", "甚至", "随便",
      "同样", "同时", "往往", "无论", "相反", "相同", "详细", "想法",
      "要是", "也许", "一切", "因此", "尤其", "于是", "直接", "完全",
      "空", "内", "既", "仅", "谈", "全",
    ],
  },
  {
    id: "hsk4-u017",
    title: "家乡变了",
    subtitle: "变化 · 成长",
    scenario: "Coming home to a town that has grown past you",
    canDo: ["说变化和出现", "说成功和达到", "说继续和加快", "说留下和失去"],
    words: [
      "本来", "当时", "从此", "改变", "成为", "产生", "出现", "成功",
      "达到", "取得", "获得", "失去", "留下", "经历", "实际上", "实在",
      "仍", "仍然", "真正", "定", "实际", "继续", "加快", "快速",
      "进入", "到来", "引起", "养成", "梦想", "活", "存", "困难",
      "大自然", "却",
    ],
  },
  {
    id: "hsk4-u018",
    title: "看演出",
    subtitle: "艺术 · 演出",
    scenario: "A night at the theatre, then an argument about the singer",
    canDo: ["说京剧和演出", "说演员和歌手", "说艺术和作品", "说流行和有趣"],
    words: [
      "幅", "钢琴", "歌声", "歌手", "精彩", "京剧", "剧院", "琴",
      "首", "弹", "吸引", "有趣", "艺术", "演", "演唱", "演出",
      "演员", "著名", "流行", "作家", "作品", "作者", "好笑", "话剧",
      "青年", "巧", "叫作", "美", "杂志", "观众", "听众",
    ],
  },
  {
    id: "hsk4-u019",
    title: "一场比赛",
    subtitle: "体育 · 比赛",
    scenario: "The final, a loud coach and a team that almost wins",
    canDo: ["说球队和队员", "说比赛和竞争", "说赢和输", "说加油和奖金"],
    words: [
      "棒", "操场", "场", "参赛", "大赛", "队", "队员", "队长",
      "打败", "功夫", "喊", "教练", "举", "排球", "乒乓球", "球队",
      "球迷", "输", "秒", "排", "强", "失败", "暂停", "赢",
      "赢得", "获奖", "获取", "加油", "奖", "奖金", "组", "顺利",
    ],
  },
  {
    id: "hsk4-u020",
    title: "小生意",
    subtitle: "生意 · 经济",
    scenario: "A factory owner explains prices, costs and a bad month",
    canDo: ["说工厂和工人", "说市场和收入", "说增加和降低", "说管理和提供"],
    words: [
      "厂", "生意", "工人", "共同", "关键", "过程", "国际", "加上",
      "经济", "管理", "交", "赚", "收入", "增长", "增加", "下降",
      "降低", "减", "市场", "全球", "加班", "提供", "多数", "大量",
      "大大", "超过", "高于", "低于", "低", "管", "当", "起到",
      "值", "现有", "降", "降价", "减轻", "浪费", "量", "份",
      "价钱", "并且", "竞争", "作为", "人员", "数", "项",
    ],
  },
  {
    id: "hsk4-u021",
    title: "明年的打算",
    subtitle: "时间 · 计划",
    scenario: "Two friends talk about next year, and mean about half of it",
    canDo: ["说将来和计划", "说目标和目的", "说日期和月份", "说再次和偶尔"],
    words: [
      "不断", "将", "将来", "今后", "理想", "目标", "目的", "速度",
      "随着", "暂时", "世纪", "永远", "一生", "推出", "放弃", "考虑",
      "首先", "之后", "之前", "日期", "日子", "月份", "年底", "前后",
      "已", "以内", "最终", "末", "再次", "再说", "偶尔", "忽然",
      "连", "留", "约", "来得及", "来不及", "按时",
    ],
  },
  {
    id: "hsk4-u022",
    title: "社会和法律",
    subtitle: "社会 · 法律",
    scenario: "A lawyer explains why rules matter and who they protect",
    canDo: ["说法律和规定", "说社会和人生", "说尊重和重视", "说判断和区别"],
    words: [
      "多样", "法", "反对", "律师", "社会", "生命", "普遍", "普通",
      "使馆", "首都", "死", "者", "尊重", "重视", "加强", "通过",
      "由", "由于", "为", "有着", "方面", "方式", "证明", "面对",
      "重点", "之", "之间", "之中", "院长", "师生", "入", "街道",
      "是否", "能否", "能够", "判断", "区别", "看法", "说法", "特点",
      "提到", "其次", "其中", "列", "而", "仅仅", "全都",
    ],
  },
  {
    id: "hsk4-u023",
    title: "中秋在家",
    subtitle: "节日 · 祝福",
    scenario: "Mid-Autumn at home: mooncakes, red envelopes and a phone call",
    canDo: ["说节日和祝福", "说月饼和红包", "说感谢和晚安", "说感动和愉快"],
    words: [
      "爱心", "红包", "美好", "民族", "庆祝", "月饼", "祝", "祝贺",
      "感动", "感人", "愉快", "难忘", "节假日", "假日", "干杯", "感谢",
      "晚安", "中餐",
    ],
  },
  {
    id: "hsk4-u024",
    title: "旧照片",
    subtitle: "回忆 · 童年",
    scenario: "An old photo album, a diary and a night of remembering",
    canDo: ["说童年和回忆", "说日记和旧事", "说后悔和可惜", "说光和夜"],
    words: [
      "回忆", "童年", "后悔", "可惜", "梦", "平常", "日常", "日记",
      "抬头", "光", "亮", "身", "压", "辛苦", "稍", "稍微",
      "少见", "大约", "等到", "另", "另外", "俩", "刀", "戴",
      "寄", "停", "停止", "火", "着火", "咳", "夜", "原来",
      "等#2",
    ],
  },
  {
    id: "hsk4-u025",
    title: "回头看，向前看",
    subtitle: "总结 · 综合",
    scenario: "Looking back on the year and saying what was worth it",
    canDo: ["说全部和许多", "说值得和理解", "说做法和答案", "用「到底、就是」"],
    words: [
      "做法", "值得", "理解", "不必", "不便", "不得不", "不够", "怀疑",
      "错误", "答案", "例如", "算", "熟悉", "仔细", "自", "整",
      "整个", "正好", "正确", "只好", "转", "无", "无法", "相比",
      "许多", "全部", "所有", "千万", "此", "此次", "此外", "从来",
      "从中", "到底", "道", "就是", "恐怕", "好好", "与", "将要",
      "人生", "做梦", "共", "相互", "性",
    ],
  },
];
