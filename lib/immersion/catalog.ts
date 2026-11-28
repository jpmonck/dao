/**
 * Free immersion resources, curated by hand.
 *
 * Two rules govern this list:
 *
 * 1. Link out, never embed. CCTV, bilibili and the news sites all have their own
 *    terms and geo-restrictions. Embedding their players would be both a licence
 *    problem and a broken page the first time a stream moves. An honest link that
 *    opens in a new tab is the correct integration.
 * 2. Describe the register, not just the topic. "News" is not a difficulty
 *    setting; CCTV-13 newsreaders speak a formal written-style register that is
 *    harder than most drama, and saying so is more useful than a star rating.
 *
 * Everything here was reachable and serving when the list was last checked.
 * Resources do move; the page says so rather than pretending otherwise.
 */

export type ImmersionLevel = "starter" | "growing" | "native";
export type ImmersionKind = "live" | "video" | "audio" | "reading" | "reference";

export interface ImmersionResource {
  id: string;
  hanzi: string;
  pinyin: string;
  name: string;
  url: string;
  kind: ImmersionKind;
  level: ImmersionLevel;
  cost: "free" | "freemium";
  /** What it is, in one sentence. */
  what: string;
  /** How to actually use it, so the link is not just a link. */
  how: string;
  /** Honest caveat: geo-blocking, ads, register, subtitles. */
  caution?: string;
}

export const LEVEL_COPY: Record<ImmersionLevel, { label: string; note: string }> = {
  starter: {
    label: "Starter",
    note: "Made for learners: slowed speech, controlled vocabulary, subtitles.",
  },
  growing: {
    label: "Growing",
    note: "Real content with a gentle on-ramp: subtitles, repetition, familiar formats.",
  },
  native: {
    label: "Native",
    note: "Made for native speakers with no allowance for you. The destination, not the start.",
  },
};

export const KIND_COPY: Record<ImmersionKind, string> = {
  live: "Live television and radio",
  video: "Video",
  audio: "Podcasts and audio",
  reading: "Reading the news",
  reference: "Classics and reference",
};

export const IMMERSION_RESOURCES: ImmersionResource[] = [
  // --- live ---------------------------------------------------------------
  {
    id: "cctv1",
    hanzi: "中央电视台 综合频道",
    pinyin: "zhōngyāng diànshìtái",
    name: "CCTV-1 live",
    url: "https://tv.cctv.com/live/cctv1/",
    kind: "live",
    level: "native",
    cost: "free",
    what: "The main national channel: evening news, drama serials, documentaries, and the odd variety show.",
    how: "Leave it on as background for a week before trying to follow it. Then pick one drama and watch the same episode twice — once for story, once with a dictionary.",
    caution:
      "Some streams are restricted outside mainland China, and the player may need a domestic connection. If it will not play, the same programming is usually on 央视频.",
  },
  {
    id: "cctv13",
    hanzi: "中央电视台 新闻频道",
    pinyin: "xīnwén píndào",
    name: "CCTV-13 news",
    url: "https://tv.cctv.com/live/cctv13/",
    kind: "live",
    level: "native",
    cost: "free",
    what: "Rolling news, all day. The same handful of stories cycle, so vocabulary repeats hard.",
    how: "The repetition is the point: a story you hear five times in one afternoon is a story you can nearly understand by the fifth. Useful for shadowing the newsreader's rhythm.",
    caution:
      "This is the hardest free register on the page — written-style Mandarin read aloud, full of set phrases and official euphemism. Expect HSK 6+ vocabulary in the first minute.",
  },
  {
    id: "yangshipin",
    hanzi: "央视频",
    pinyin: "yāngshìpín",
    name: "Yangshipin",
    url: "https://www.yangshipin.cn/",
    kind: "live",
    level: "native",
    cost: "free",
    what: "The official app and site for every CCTV channel, plus dramas and sports.",
    how: "Use it when a CCTV browser stream refuses to play. It is the same broadcaster, so the register is identical.",
    caution: "Account required for some content; app is mainland-oriented.",
  },
  {
    id: "cgtn",
    hanzi: "中国环球电视网",
    pinyin: "zhōngguó huánqiú diànshìwǎng",
    name: "CGTN live",
    url: "https://www.cgtn.com/live",
    kind: "live",
    level: "growing",
    cost: "free",
    what: "China's international broadcaster, streaming in several languages including Mandarin.",
    how: "Watch a Mandarin programme you have already seen in English. Knowing the story removes the comprehension load and leaves the language.",
    caution: "Much of the schedule is English; check the language before investing time.",
  },
  {
    id: "cnr",
    hanzi: "中央人民广播电台",
    pinyin: "zhōngyāng rénmín guǎngbō diàntái",
    name: "China National Radio",
    url: "https://www.cnr.cn/",
    kind: "live",
    level: "native",
    cost: "free",
    what: "State radio: talk, phone-ins, and music programming.",
    how: "Radio is the best background immersion because there is nothing to read. Put it on while cooking and stop trying to understand every word.",
  },

  // --- video --------------------------------------------------------------
  {
    id: "bilibili",
    hanzi: "哔哩哔哩",
    pinyin: "bìlībìlī",
    name: "Bilibili",
    url: "https://www.bilibili.com/",
    kind: "video",
    level: "growing",
    cost: "free",
    what: "China's main video platform: explainers, history, cooking, study vlogs, and a large language-learning corner.",
    how: "Search 中文学习 or 汉语听力 for graded material, or pick a topic you already like in English. Turn on 弹幕 (danmaku, the floating comments) — they teach you slang and jokes that subtitles never will.",
    caution: "Comments and danmaku are unmoderated and can be crude. No English interface.",
  },
  {
    id: "douban",
    hanzi: "豆瓣",
    pinyin: "dòubàn",
    name: "Douban",
    url: "https://www.douban.com/",
    kind: "video",
    level: "growing",
    cost: "free",
    what: "Film, book and music reviews written by ordinary readers — short, opinionated, and conversational.",
    how: "Read the reviews of a film you have seen. You know the plot, so you are only decoding opinion, which is where the useful vocabulary lives.",
  },

  // --- audio --------------------------------------------------------------
  {
    id: "xiaoyuzhou",
    hanzi: "小宇宙",
    pinyin: "xiǎoyǔzhòu",
    name: "Xiaoyuzhou",
    url: "https://www.xiaoyuzhoufm.com/",
    kind: "audio",
    level: "native",
    cost: "free",
    what: "A podcast app full of unscripted conversation: two people talking over each other, interrupting, laughing. Search 故事FM inside it for first-person documentaries.",
    how: "Start with a topic podcast rather than an interview. One voice, one subject, and a host who repeats their own points is far easier than a panel.",
    caution: "Native speed, no transcript. This is where you find out that textbook dialogues sound nothing like people.",
  },
  {
    id: "ximalaya",
    hanzi: "喜马拉雅",
    pinyin: "xǐmǎlāyǎ",
    name: "Ximalaya",
    url: "https://www.ximalaya.com/",
    kind: "audio",
    level: "growing",
    cost: "freemium",
    what: "Audiobooks, 有声书, children's stories, and language courses.",
    how: "Children's stories (儿童故事) are genuinely useful for adults: clear diction, simple plot, and no shame in it. Many are free.",
    caution: "Much of the catalogue is paid or region-locked; the free tier is still large.",
  },
  // --- reading ------------------------------------------------------------
  {
    id: "people",
    hanzi: "人民日报",
    pinyin: "rénmín rìbào",
    name: "People's Daily",
    url: "https://www.people.com.cn/",
    kind: "reading",
    level: "native",
    cost: "free",
    what: "The official newspaper. Formal, predictable, and highly patterned.",
    how: "Read only the headlines. They are short, complete sentences, and headline grammar (四字格, omitted particles) is a skill worth having on its own.",
    caution: "Heavy official register; not how anyone speaks.",
  },
  {
    id: "xinhua",
    hanzi: "新华网",
    pinyin: "xīnhuá wǎng",
    name: "Xinhua",
    url: "http://www.xinhuanet.com/",
    kind: "reading",
    level: "native",
    cost: "free",
    what: "The state news agency's site: wire stories, photos, and short reports.",
    how: "Wire copy is formulaic, which means the same 100 words recur. Learn those 100 and a surprising amount of the page opens up.",
  },
  {
    id: "chinanews",
    hanzi: "中国新闻网",
    pinyin: "zhōngguó xīnwén wǎng",
    name: "China News Service",
    url: "https://www.chinanews.com.cn/",
    kind: "reading",
    level: "native",
    cost: "free",
    what: "General news with a lighter, more tabloid tone than People's Daily.",
    how: "Better first newspaper than the official ones: shorter sentences, more human-interest stories, closer to ordinary prose.",
  },
  {
    id: "jiemian",
    hanzi: "界面新闻",
    pinyin: "jièmiàn xīnwén",
    name: "Jiemian News",
    url: "https://www.jiemian.com/",
    kind: "reading",
    level: "native",
    cost: "free",
    what: "Business and finance reporting with actual analysis rather than press releases.",
    how: "Use it once you can read a news story without a dictionary. Explainer pieces are long but written in complete, logical paragraphs.",
  },
  {
    id: "huxiu",
    hanzi: "虎嗅",
    pinyin: "hǔxiù",
    name: "Huxiu",
    url: "https://www.huxiu.com/",
    kind: "reading",
    level: "native",
    cost: "free",
    what: "Tech and business commentary, written by people with opinions.",
    how: "Argumentative prose, which is a different skill from news: you have to track a claim to the end of the paragraph.",
    caution: "Dense, jargon-heavy, and often paywalled after a few articles.",
  },
  {
    id: "zaobao",
    hanzi: "联合早报",
    pinyin: "liánhé zǎobào",
    name: "Lianhe Zaobao",
    url: "https://www.zaobao.com/",
    kind: "reading",
    level: "growing",
    cost: "freemium",
    what: "Singapore's main Chinese paper, in simplified characters.",
    how: "A useful middle ground: the register is journalistic but less official, and the coverage includes stories the mainland press does not run.",
    caution: "Metered paywall.",
  },

  // --- reference ----------------------------------------------------------
  {
    id: "zdic",
    hanzi: "汉典",
    pinyin: "hàndiǎn",
    name: "Han Dian",
    url: "https://www.zdic.net/",
    kind: "reference",
    level: "growing",
    cost: "free",
    what: "Character dictionary with etymology, 说文解字, 康熙字典, stroke order and historical forms.",
    how: "Look up a character you keep forgetting and read why it is shaped that way. This is the reference that makes the /characters pages make sense.",
    caution: "Interface is Chinese-only and dated.",
  },
  {
    id: "ctext",
    hanzi: "中国哲学书电子化计划",
    pinyin: "zhōngguó zhéxué shū diànzǐhuà jìhuà",
    name: "Chinese Text Project",
    url: "https://ctext.org/",
    kind: "reference",
    level: "native",
    cost: "free",
    what: "The classics with parallel translations: 论语, 道德经, 史记, and hundreds more.",
    how: "Read one sentence of 论语 a day beside the translation. Classical Chinese is compact enough that a sentence is a real, finishable unit.",
    caution: "Classical grammar is a separate language from modern Mandarin.",
  },
  {
    id: "gushiwen",
    hanzi: "古诗文网",
    pinyin: "gǔshīwén wǎng",
    name: "Gushiwen",
    url: "https://www.gushiwen.cn/",
    kind: "reference",
    level: "native",
    cost: "free",
    what: "Classical poetry and prose with annotations and modern renderings.",
    how: "Poems are short, rhythmic and heavily annotated here — the easiest entry into 文言文, and the source of most 成语.",
  },
  {
    id: "zwikipedia",
    hanzi: "维基百科",
    pinyin: "wéijī bǎikē",
    name: "Chinese Wikipedia",
    url: "https://zh.wikipedia.org/",
    kind: "reference",
    level: "growing",
    cost: "free",
    what: "Encyclopedic prose on any topic you already know something about.",
    how: "The single best coverage-matched reading source: read the article on a subject you know well in English, and unknown vocabulary is the only unknown.",
  },

  // --- learner-made -------------------------------------------------------
  {
    id: "mandarinbean",
    hanzi: "",
    pinyin: "",
    name: "MandarinBean",
    url: "https://mandarinbean.com/",
    kind: "reading",
    level: "starter",
    cost: "free",
    what: "Graded reading and listening passages with transcripts, sorted by HSK level.",
    how: "Pick one level below where you think you are. Extensive reading only works when almost every word is already known.",
  },
  {
    id: "littlefox",
    hanzi: "Little Fox 中文",
    pinyin: "xiǎo húli zhōngwén",
    name: "Little Fox Chinese",
    url: "https://www.littlefox.com/zh",
    kind: "video",
    level: "starter",
    cost: "freemium",
    what: "Animated graded stories with subtitles, built for children learning Chinese.",
    how: "Watch a series in order. The vocabulary is deliberately recycled across episodes, which is exactly what repetition should look like.",
    caution: "Childish by design; that is also what makes it work.",
  },
  {
    id: "hackingchinese",
    hanzi: "",
    pinyin: "",
    name: "Hacking Chinese",
    url: "https://www.hackingchinese.com/",
    kind: "reference",
    level: "starter",
    cost: "free",
    what: "Years of method articles on vocabulary, tones, reading and listening, by a serious learner.",
    how: "Read the tone and character-encoding articles before you build a study habit, not after.",
  },
];

export function resourcesByKind(): Array<{
  kind: ImmersionKind;
  title: string;
  items: ImmersionResource[];
}> {
  return (Object.keys(KIND_COPY) as ImmersionKind[]).map((kind) => ({
    kind,
    title: KIND_COPY[kind],
    items: IMMERSION_RESOURCES.filter((resource) => resource.kind === kind),
  }));
}
