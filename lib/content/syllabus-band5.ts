/**
 * The authored HSK 5 syllabus: twenty-five units in teaching order.
 *
 * HSK 5 arrived with twenty-five authored scenes (a deadline that slips, a
 * restaurant that nearly closed, a resignation at dinner) and a word list
 * still chunked in the official list's alphabetical order. The scenes were
 * already readable at 97.4%, but five of their turns reached past the unit
 * that taught the word they needed, and sixteen units contained two words
 * whose top gloss was identical, so a recall prompt had two right answers.
 *
 * ## The rule
 *
 * Each unit's authored dialogue must be readable by the end of that unit,
 * using the vocabulary of that unit and every earlier unit (plus bands 1-4).
 * A word moves only when a scene needs it before its alphabetical slot, and it
 * moves to the earliest scene that says it. Everything else keeps the official
 * list's order, because re-theming 1,589 rows into twenty-five
 * topics would be invention, not authorship.
 *
 * ## The prompt rule
 *
 * `lib/audio/build-lesson.test.ts` refuses a unit in which two words share
 * their top gloss. 32 fill words moved to the nearest unit whose prompt
 * set did not already contain their gloss. No gloss override was needed:
 * every collision in this band could be separated by placement, so
 * `content/vendor/word-overrides.json` is untouched.
 *
 * ## What moved
 *
 *   - 约定 unit 23 → 4, because the unit 4 dialogue says it first.
 *   - 家务 unit 9 → 6, because the unit 6 dialogue says it first.
 *   - 老板 unit 11 → 10, because the unit 10 dialogue says it first.
 *   - 替 unit 18 → 16, because the unit 16 dialogue says it first.
 *
 * Those are the 4 words a scene needed before its official slot. The other
 * 32 moves separate prompt glosses, each to the nearest unit whose prompt
 * set did not already contain the word's gloss. Sizes vary (52-69 words) because a colliding word
 * changes units rather than the scene being broken. Nothing is added and
 * nothing is removed: 1,589 rows, placed exactly once. The two rows of
 * 多音字 spellings (like 调 diào and 调 tiáo) keep their separate identities.
 *
 * `grammar` is intentionally omitted: HSK 5's grammar sequence is unchanged by
 * this resequencing, so the spine keeps slicing its grammar points in source
 * order exactly as before.
 *
 * Readability is measured, not assumed: `measureBandSequencing(5)` reports
 * 100% at the time of writing, with zero forward references.
 */

import type { SyllabusUnit } from "./syllabus-band1";

export const BAND5_SYLLABUS: Omit<SyllabusUnit, "grammar">[] = [
  {
    id: "hsk5-u001",
    title: "报告交不了",
    subtitle: "工作 · 截止日期",
    scenario: "A team member tells his manager, at the end of the day, that a report due tomorrow will not be finished",
    canDo: ["说进度和困难", "说质量和时间", "请同事帮忙", "约定新的期限"],
    words: [
      "哎", "哎呀", "唉", "爱护", "安", "安全带", "安慰", "安装", "暗", "熬夜", "把握", "白", "半夜", "傍晚", "包裹",
      "包含", "包括", "包装", "薄", "宝", "宝贝", "宝贵", "保", "保安", "保持", "保存", "保险", "保质期", "报到", "报道",
      "报告", "报警", "抱怨", "暴雨", "背后", "背景", "被子", "本#2", "本地", "本领", "本人", "本质", "比分", "比例",
      "比喻", "彼此", "必", "必然", "必需", "必要", "毕竟", "闭幕式", "避免", "变动", "便", "便利", "便利店", "标题",
      "标志", "表达", "表面", "表明", "表情",
    ],
  },
  {
    id: "hsk5-u002",
    title: "差点关门的店",
    subtitle: "生意 · 采访",
    scenario: "A reporter interviews the owner of a small restaurant that almost went out of business two years ago",
    canDo: ["说经营和改变", "说差别和差距", "说成功和失败", "采访一个人"],
    words: [
      "别#2", "饼", "病房", "病情", "拨打", "玻璃", "博物馆", "补充", "不得了", "不符", "不利", "不良", "不然", "不幸",
      "不要紧", "不足", "步行", "才#2", "裁判", "采访", "采取", "采用", "彩色", "参考", "参与", "餐饮", "藏", "操作",
      "册", "测", "测试", "曾经", "叉子", "差别", "差距", "插", "拆", "产", "产量", "产品", "产业", "长处", "长度",
      "长久", "长期", "长途", "长远", "尝试", "常识", "场所", "超出", "超级", "超速", "朝", "吵", "炒", "车祸", "车库",
      "车辆", "车厢", "车主", "彻底", "保留",
    ],
  },
  {
    id: "hsk5-u003",
    title: "没人想要的评价",
    subtitle: "工作 · 评价",
    scenario: "A performance review turns into an argument about whether an employee is too careful",
    canDo: ["说承认和承担", "说成本和创新", "接受批评", "谈成长"],
    words: [
      "沉", "沉默", "称#2", "称为", "称赞", "成本", "成分", "成果", "成就", "成立", "成年", "成人", "成熟", "成员",
      "成长", "承担", "承认", "承受", "城区", "乘务员", "程度", "程序", "橙子", "池", "持续", "尺子", "翅膀", "冲",
      "充电", "充分", "充满", "充值", "充足", "虫子", "重复", "宠物", "抽", "丑", "臭", "出版", "出色", "出售", "出席",
      "出自", "初", "初级", "初期", "除夕", "处", "处理", "处于", "传", "传播", "传递", "传说", "传统", "窗台", "床单",
      "创新", "创业", "创作", "词汇", "曾", "超",
    ],
  },
  {
    id: "hsk5-u004",
    title: "他今天辞职了",
    subtitle: "工作 · 家庭",
    scenario: "A man tells his wife at dinner that he resigned that morning, without warning her",
    canDo: ["说辞职和待遇", "说存款和收入", "达成一个约定", "说大胆和清楚"],
    words: [
      "辞职", "此后", "此前", "此时", "刺激", "从不", "从而", "从前", "从事", "促进", "促使", "促销", "催", "存放",
      "存款", "存在", "措施", "达成", "打扮", "打包", "打断", "打破", "打听", "大胆", "大多", "大会", "大力", "大妈",
      "大米", "大脑", "大批", "大厦", "大事", "大象", "大型", "大爷", "大于", "大众", "代", "代表", "代替", "带动",
      "待遇", "担任", "单", "单独", "单一", "单元", "胆小", "淡", "当地", "当年", "当前", "当中", "挡", "当成", "当作",
      "导演", "导致", "到达", "到期", "道理", "灯光", "登", "创造", "称", "约定",
    ],
  },
  {
    id: "hsk5-u005",
    title: "地板上的印子",
    subtitle: "租房 · 退房",
    scenario: "A tenant hands back the keys and the landlord inspects the flat for damage",
    canDo: ["说地面和电器", "对比新旧照片", "说登记和丢失", "处理押金"],
    words: [
      "登记", "登录", "等待", "等候", "等于", "低头", "的确", "敌人", "地理", "地面", "地区", "地位", "地下", "地震",
      "递", "点心", "点赞", "电池", "电动", "电器", "电商", "电视台", "电子版", "调", "调研", "定期", "丢失", "动画",
      "动人", "动手", "冻", "洞", "豆腐", "豆浆", "独立", "独特", "独自", "读音", "堵", "度", "短处", "短期", "断",
      "堆", "队伍", "对比", "对待", "对手", "对象", "吨", "朵", "躲", "儿女", "二手", "二维码", "发表", "发布", "发达",
      "发挥", "发明", "发起", "发言", "发音", "罚",
    ],
  },
  {
    id: "hsk5-u006",
    title: "冰箱上的清单",
    subtitle: "家务 · 分工",
    scenario: "A couple argue about housework; one of them has written down every chore for a week",
    canDo: ["说家务和负担", "分配任务", "分析问题", "否认和承认"],
    words: [
      "罚款", "法院", "番茄", "翻", "繁荣", "反", "反而", "反复", "反应", "反映", "反正", "返回", "范围", "方", "方案",
      "防", "防止", "房屋", "仿佛", "访问", "飞行", "飞行员", "非洲", "分别", "分布", "分类", "分离", "分配", "分手",
      "分析", "分享", "纷纷", "奋斗", "丰富多彩", "风格", "风俗", "风险", "疯狂", "否定", "否认", "夫妇", "扶", "服装",
      "福", "付出", "负担", "妇女", "复制", "副", "富", "富有", "改革", "改进", "改善", "改天", "改正", "盖", "概括",
      "概念", "敢于", "刚好", "高大", "高档", "高度", "家务",
    ],
  },
  {
    id: "hsk5-u007",
    title: "五年换三份工作",
    subtitle: "面试 · 经历",
    scenario: "A job interview turns to the candidate's habit of leaving after a year or two",
    canDo: ["说跳槽和理由", "说能力和经验", "解释频繁换工作", "谈稳定"],
    words: [
      "高级", "高科技", "高效", "搞", "告别", "歌词", "歌曲", "格外", "隔", "个别", "个人", "个性", "各行各业", "各自",
      "根", "根本", "更换", "更新", "工程", "工程师", "工具", "工业", "工艺", "公布", "公平", "公务员", "公寓", "功能",
      "恭喜", "共享", "贡献", "沟通", "构成", "古代", "古老", "鼓", "鼓掌", "固定", "故乡", "挂号", "怪", "关闭", "观察",
      "观点", "观念", "冠军", "光临", "光明", "光线", "广", "广场", "广大", "广泛", "规律", "规模", "规则", "柜子",
      "贵姓", "滚", "锅", "国画", "国庆", "果然",
    ],
  },
  {
    id: "hsk5-u008",
    title: "一只虾不会有事的",
    subtitle: "饮食 · 过敏",
    scenario: "A diner with a seafood allergy questions a waiter about what is in a dish",
    canDo: ["说过敏和含量", "问菜里有什么", "说后果和忽视", "提醒风险"],
    words: [
      "果实", "过分", "过敏", "过期", "过于", "哈", "海关", "海外", "海鲜", "含", "含量", "含有", "汗水", "行业", "好评",
      "好运", "好转", "好奇", "合", "合法", "合理", "合同", "合影", "合作", "河流", "盒饭", "黑", "红", "猴子", "后果",
      "厚度", "呼吸", "忽视", "胡同", "湖", "蝴蝶", "互动", "户外", "花费", "划", "滑", "化", "化学", "画面", "话费",
      "话题", "环节", "缓解", "缓慢", "黄瓜", "黄金", "灰", "灰色", "挥", "恢复", "回收", "汇率", "婚礼", "火锅", "伙",
      "伙伴", "或是", "或许", "古",
    ],
  },
  {
    id: "hsk5-u009",
    title: "脚伤要休息两周",
    subtitle: "医院 · 急诊",
    scenario: "A patient who has been dieting hard comes to the emergency department with a leg injury",
    canDo: ["说受伤和减肥", "说检查和休息", "问多久能好", "听医生建议"],
    words: [
      "货物", "机构", "机器", "机器人", "肌肉", "激烈", "及", "及格", "级", "极其", "即将", "急忙", "急需", "急诊",
      "疾病", "集", "集合", "集体", "集中", "挤", "计算", "计算机", "记录", "记忆", "记载", "纪录片", "纪念", "纪念日",
      "技能", "系", "季度", "加工", "加热", "加深", "加速", "家电", "嘉宾", "甲", "假如", "价值", "驾驶", "驾照", "架",
      "坚强", "艰苦", "捡", "减肥", "剪刀", "简历", "简直", "建立", "建设", "建筑", "渐渐", "键", "键盘", "将近", "讲话",
      "讲究", "过度",
    ],
  },
  {
    id: "hsk5-u010",
    title: "楼下的酒吧",
    subtitle: "邻里 · 噪音",
    scenario: "A resident confronts the owner of a new bar about noise late at night",
    canDo: ["说噪音和营业时间", "找老板交涉", "说空间和距离", "提出要求"],
    words: [
      "讲述", "讲座", "奖励", "降水", "交换", "交往", "交易", "浇", "角度", "脚步", "较", "教材", "阶段", "接触", "接待",
      "接近", "接收", "节省", "结", "结构", "结合", "结论", "届", "今日", "尽快", "尽量", "紧", "紧急", "紧密", "谨慎",
      "尽力", "进步", "进口", "进一步", "近代", "近年来", "近期", "近日", "经典", "经营", "惊喜", "精力", "精神", "静",
      "久远", "酒吧", "救", "救护车", "就业", "居民", "居然", "居住", "橘子", "巨大", "具备", "具体", "具有", "剧场",
      "据", "据说", "距", "捐", "决赛", "决心", "剪", "建", "建造", "纪录", "老板",
    ],
  },
  {
    id: "hsk5-u011",
    title: "安静的分离",
    subtitle: "婚姻 · 分开",
    scenario: "A married couple, alone at the kitchen table, agree to separate without a row",
    canDo: ["说离婚和分开", "说理由和决定", "谈房子和以后", "平静地告别"],
    words: [
      "角色", "绝对", "开发", "开放", "开幕", "开幕式", "开水", "开通", "开业", "开展", "看望", "看作", "靠", "靠近",
      "科研", "颗", "可见", "可靠", "可怕", "克服", "客服", "客观", "客户", "空间", "空中", "控制", "口袋", "口味", "库",
      "宽", "宽度", "亏", "昆虫", "扩大", "来源", "劳动", "老百姓", "老公", "老婆", "姥姥", "姥爷", "乐观", "乐趣", "泪",
      "泪水", "类", "类似", "类型", "厘米", "离婚", "离职", "梨", "里头", "理论", "理由", "力量", "立即", "立刻", "利润",
      "利益", "利用", "连接",
    ],
  },
  {
    id: "hsk5-u012",
    title: "句子漂亮，逻辑不对",
    subtitle: "论文 · 修改",
    scenario: "A postgraduate student meets her supervisor about a thesis draft that has been rewritten but not rethought",
    canDo: ["说论文和逻辑", "指出矛盾", "要求明确", "描述修改意见"],
    words: [
      "连忙", "连续", "联合", "脸色", "恋爱", "良好", "粮食", "了不起", "列车", "临时", "灵活", "铃", "领", "领带",
      "领取", "领先", "领域", "令", "浏览", "留言", "流传", "流感", "龙", "漏", "陆地", "陆续", "录", "录取", "录音",
      "路人", "路线", "旅行社", "论文", "逻辑", "骂", "买卖", "满足", "忙碌", "毛笔", "毛病", "矛盾", "没法儿", "玫瑰",
      "媒体", "美术", "美味", "魅力", "门诊", "迷", "迷路", "秘密", "秘书", "密切", "面积", "面临", "面向", "描述",
      "敏感", "名称", "名牌", "名片", "明确", "力",
    ],
  },
  {
    id: "hsk5-u013",
    title: "袋子里的五千块",
    subtitle: "派出所 · 报警",
    scenario: "A young woman calls the police station about her grandmother, who has just withdrawn her savings",
    canDo: ["说经过和年纪", "描述人和东西", "报案和记录", "说担心"],
    words: [
      "明显", "明星", "命", "命运", "摸", "模糊", "模式", "陌生", "某", "木头", "目光", "哪怕", "男子", "难得", "难度",
      "难以", "闹", "闹钟", "内部", "能干", "年初", "年代", "年纪", "年夜饭", "念", "牛仔裤", "农民", "农业", "浓",
      "女子", "哦", "欧洲", "偶然", "拍摄", "排列", "派", "派出所", "跑道", "陪伴", "培养", "赔", "配", "配合", "配送",
      "盆", "碰", "碰见", "批#2", "批准", "匹", "骗", "拼", "拼音", "品", "品牌", "品质", "品种", "聘请", "平",
      "平安", "平衡", "平静", "面#2", "领导",
    ],
  },
  {
    id: "hsk5-u014",
    title: "十一点过十分",
    subtitle: "家庭 · 规则",
    scenario: "A parent and a teenager argue about a phone rule that has just been broken by ten minutes",
    canDo: ["说时间和规矩", "说明理由", "表达情绪", "商量惩罚"],
    words: [
      "平均", "平台", "评", "评价", "凭", "凭借", "屏幕", "破坏", "普及", "期待", "期间", "齐", "其", "其余", "奇迹",
      "企业", "气球", "汽油", "签", "签订", "签名", "签字", "前进", "前来", "前途", "前往", "浅", "欠", "强大", "强调",
      "强度", "强烈", "墙", "抢", "抢救", "悄悄", "切", "亲", "亲爱", "亲朋好友", "亲切", "亲情", "亲人", "亲自", "勤奋",
      "青", "轻易", "轻重", "情感", "情景", "情绪", "请教", "请求", "穷", "区域", "趋势", "去世", "权", "权利", "全力",
      "全面", "全体", "全新", "劝", "培训", "批",
    ],
  },
  {
    id: "hsk5-u015",
    title: "山里的一年",
    subtitle: "支教 · 选择",
    scenario: "A teacher tries to recruit a young professional to spend a year teaching at a village school",
    canDo: ["说山区和缺乏", "说服别人", "说善良和责任", "谈条件"],
    words: [
      "缺乏", "确保", "确定", "确认", "群", "群体", "燃烧", "绕", "热爱", "热量", "热烈", "热心", "人才", "人工", "人际",
      "人口", "人类", "人力", "人民", "人民币", "人群", "人体", "人物", "忍", "认", "日历", "日用品", "如", "如此",
      "如何", "如今", "如同", "如下", "软", "软件", "弱", "洒", "赛场", "色彩", "沙漠", "沙子", "傻", "晒", "山区",
      "删除", "扇子", "善良", "善于", "擅长", "伤害", "商人", "商务", "商业", "赏", "上传", "上下", "上涨", "烧", "烧烤",
    ],
  },
  {
    id: "hsk5-u016",
    title: "他改过的数字",
    subtitle: "工作 · 失误",
    scenario: "After a meeting, a junior colleague confronts the senior who quietly corrected his mistake in front of the client",
    canDo: ["说失误和改正", "表达不满", "说明替人做事", "要求坦白"],
    words: [
      "蛇", "舍不得", "舍得", "设备", "设计", "设立", "设施", "设置", "社区", "摄影", "伸", "身材", "身份", "深度",
      "深厚", "深刻", "深入", "深远", "神话", "神秘", "升", "升级", "升温", "生产", "生存", "生动", "生物", "生肖",
      "生长", "省#2", "省份", "省会", "胜利", "失恋", "失眠", "失误", "失业", "诗", "诗人", "湿", "石头", "时差",
      "时常", "时代", "时刻", "时期", "实力", "实习", "实现", "实行", "实验", "实验室", "实用", "食用", "使得", "始终",
      "市民", "式", "似的", "事故", "事件", "上升", "伤", "删", "商家", "扇", "替",
    ],
  },
  {
    id: "hsk5-u017",
    title: "手术可以等",
    subtitle: "医院 · 手术",
    scenario: "A patient has read alarming things online and wants to delay surgery; the surgeon disagrees",
    canDo: ["说病情和治疗", "说风险和后果", "劝人别拖", "解释专业判断"],
    words: [
      "事实", "事物", "事先", "事业", "试卷", "试验", "试用", "视为", "适当", "适用", "收获", "收集", "收看", "手段",
      "手工", "手术", "手套", "手续", "手指", "守", "首次", "售价", "书法", "书房", "书架", "舒适", "输入", "蔬菜",
      "熟练", "熟人", "属于", "鼠标", "束", "树木", "数据", "摔", "双方", "水分", "税", "睡眠", "顺", "说不定", "说服",
      "私人", "思考", "思维", "思想", "四处", "四周", "似乎", "搜", "搜索", "宿舍", "酸甜苦辣", "随", "随后", "随时",
      "随手", "随意", "碎", "损害", "损失", "缩短", "缩小", "实施", "实践", "胜",
    ],
  },
  {
    id: "hsk5-u018",
    title: "坏了的锁",
    subtitle: "租房 · 看房",
    scenario: "A landlord shows a flat; the tenant likes it but finds small faults and uses them to bargain",
    canDo: ["说房子的问题", "讨价还价", "说特色和缺点", "决定租不租"],
    words: [
      "所", "锁", "他人", "台灯", "台阶", "太太", "谈话", "桃", "套", "特产", "特殊", "特有", "特征", "提倡", "提交",
      "提起", "提升", "提问", "题目", "体会", "体力", "体现", "体验", "天空", "天上", "甜品", "填", "挑", "挑选", "调",
      "调皮", "调整", "挑战", "跳高", "跳远", "贴", "铁路", "停留", "通常", "通行", "同", "同情", "同一", "统计", "统一",
      "痛苦", "投", "投入", "突出", "图画", "图书", "土地", "土豆", "兔子", "团", "团队", "推动", "推广", "推荐", "推进",
      "退",
    ],
  },
  {
    id: "hsk5-u019",
    title: "天花板在漏水",
    subtitle: "住房 · 维修",
    scenario: "A resident whose bedroom ceiling is leaking confronts the property manager for the third time",
    canDo: ["说漏水和维修", "第三次投诉", "要求赔偿", "说责任"],
    words: [
      "退出", "退还", "退休", "拖鞋", "外部", "外公", "外观", "外婆", "外形", "弯", "完美", "完善", "完整", "玩具",
      "万一", "网络", "往返", "危害", "威胁", "微笑", "为#2", "违法", "违反", "围", "围巾", "围绕", "唯一", "维持",
      "维修", "伟大", "尾巴", "未来", "位于", "位置", "胃", "喂#2", "温暖", "文学", "稳定", "问卷", "卧室", "握",
      "握手", "无关", "无奈", "无数", "无限", "无效", "五颜六色", "武术", "舞蹈", "舞台", "物价", "物理", "物品", "物业",
      "物质", "雾", "西餐", "西装", "吸管", "吸收", "戏", "戏剧", "特色", "疼痛",
    ],
  },
  {
    id: "hsk5-u020",
    title: "再多二十位客人",
    subtitle: "婚礼 · 宴席",
    scenario: "A bride and groom disagree, two weeks before the wedding, about whether to move the banquet to a bigger hall",
    canDo: ["说婚礼和客人", "商量场地", "说预算", "做决定"],
    words: [
      "系统", "细节", "下载", "先后", "先进", "闲", "显得", "显然", "显示", "县", "现场", "现代", "现代化", "现实",
      "现象", "现状", "限制", "线路", "乡", "乡村", "相处", "相当", "相对", "相关", "相似", "享受", "响声", "想念",
      "想象", "向上", "项目", "相册", "象征", "橡皮", "消费", "消费者", "消化", "消极", "消失", "销量", "销售", "小姐",
      "小型", "小于", "效率", "协议", "斜", "写作", "心理", "心态", "欣赏", "新郎", "新娘", "新人", "新型", "信封",
      "信任", "信用", "行程", "行动", "行人", "行驶", "行为", "行走",
    ],
  },
  {
    id: "hsk5-u021",
    title: "你不是在念课本",
    subtitle: "演讲 · 比赛",
    scenario: "A speech coach stops a contestant mid-rehearsal; the contestant is close to tears",
    canDo: ["说演讲和表达", "指出问题", "鼓励别人", "调整语气"],
    words: [
      "形成", "形容", "形式", "形势", "形象", "形状", "幸运", "性质", "休闲", "修改", "修建", "虚心", "需", "需求",
      "宣布", "宣传", "选手", "学分", "学科", "学历", "学年", "学术", "学者", "雪糕", "寻找", "询问", "训练", "迅速",
      "压岁钱", "呀", "押金", "鸭子", "牙齿", "延长", "严肃", "沿", "研发", "研制", "眼", "眼泪", "演讲", "阳台", "样式",
      "腰", "摇", "咬", "药物", "要不", "要不是", "业务", "业余", "夜间", "夜市", "一次性", "一代", "一旦", "一路",
      "一路顺风", "一致", "医疗", "医学", "依据", "依靠", "移",
    ],
  },
  {
    id: "hsk5-u022",
    title: "午饭里的一只虾",
    subtitle: "幼儿园 · 过敏",
    scenario: "A parent discovers at pick-up time that a child with a seafood allergy was given prawns at kindergarten",
    canDo: ["说孩子和午饭", "质问老师", "说过敏的后果", "要求解释"],
    words: [
      "依然", "移动", "遗憾", "疑问", "乙", "以", "以及", "以来", "亿", "义务", "意识", "意外", "意味着", "意义", "因而",
      "因素", "音量", "引进", "饮食", "印刷", "应当", "迎", "迎接", "营养", "营业", "影片", "影视", "应对", "应用", "硬",
      "硬件", "拥抱", "拥有", "勇气", "用法", "用户", "用力", "用品", "用途", "优惠", "优良", "优美", "优势", "优质",
      "悠久", "由此", "邮寄", "邮局", "邮票", "犹豫", "油条", "游览", "有害", "有力", "有利", "有限", "有益", "有助于",
      "幼儿园", "娱乐", "雨水", "语气", "语文", "药品", "预测",
    ],
  },
  {
    id: "hsk5-u023",
    title: "订错的年夜饭",
    subtitle: "预订 · 节日",
    scenario: "A customer calls a restaurant to confirm a New Year's Day booking and discovers it was made for the wrong date",
    canDo: ["说预订和日期", "确认时间", "解决错误", "说节日安排"],
    words: [
      "语音", "玉米", "预订", "预防", "预计", "预约", "元旦", "员工", "原", "原有", "原则", "圆", "愿", "愿望", "运",
      "运费", "运气", "运输", "运用", "在场", "在乎", "在内", "在线", "在于", "赞成", "糟", "糟糕", "早期", "早晚",
      "早已", "造", "造成", "增", "增进", "增强", "赠", "赠送", "炸", "摘", "窄", "展开", "展览", "展示", "展现",
      "占", "占线", "站台", "涨", "涨价", "掌声", "掌握", "账号", "账户", "着凉", "召开", "折扣", "哲学", "针对", "珍贵",
      "珍惜",
    ],
  },
  {
    id: "hsk5-u024",
    title: "不太科学",
    subtitle: "中医 · 失眠",
    scenario: "A patient who distrusts Chinese medicine consults a doctor of traditional Chinese medicine about insomnia",
    canDo: ["说中医和西医", "说失眠和药物", "表达怀疑", "讨论疗效"],
    words: [
      "真诚", "真实", "诊断", "阵", "争", "争取", "整齐", "整体", "整整", "正如", "证据", "证书", "政府", "政治", "挣",
      "支", "知名", "执行", "直", "直播", "职场", "职工", "止", "指导", "至", "至今", "志愿者", "制订", "制定", "制度",
      "制造", "制作", "治", "治疗", "智慧", "智能", "中华", "中华民族", "中级", "中介", "中期", "中外", "中心", "中药",
      "中医", "种类", "种子", "众多", "种植", "重大", "重量", "周年", "猪", "竹子", "逐步", "逐渐", "主持", "主动",
      "主观", "主人", "主任", "主食", "主题", "主席", "展出", "装饰", "预报",
    ],
  },
  {
    id: "hsk5-u025",
    title: "超支两千",
    subtitle: "装修 · 预算",
    scenario: "A couple discover that renovation costs have quietly grown; one of them has already sold the car to cover it",
    canDo: ["说装修和预算", "说超支", "商量钱的事", "解决分歧"],
    words: [
      "煮", "住房", "住宿", "住址", "注册", "注重", "抓", "抓紧", "专家", "专心", "转变", "转告", "装修", "状况", "状态",
      "撞", "追", "追求", "咨询", "姿势", "资格", "资金", "资源", "子女", "紫", "自从", "自动", "自觉", "自身", "自由",
      "字母", "综合", "总部", "总共", "总数", "总体", "总统", "总之", "租金", "足够", "族", "阻止", "组成", "组合",
      "组织", "嘴巴", "最初", "最佳", "醉", "尊敬", "遵守", "作出",
    ],
  },
];
