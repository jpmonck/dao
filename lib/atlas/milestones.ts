import type { Milestone } from "./graph";

/**
 * The atlas data.
 *
 * Two rules for anything added here:
 *
 * 1. A milestone is a capability a stranger could test, never a lesson title.
 *    "Hear tones across talkers" is a milestone. "Unit 3: Greetings" is not.
 * 2. Every `remediate` edge must name a cause the learner would not have guessed.
 *    If the obvious fix is "do the same thing more", it is not a remediation.
 */
export const MILESTONES: Milestone[] = [
  // ---------------------------------------------------------------- sound ---
  {
    id: "sound.tones-isolated",
    domain: "sound",
    tier: 1,
    title: "Hear the four tones in isolation",
    can: "Tell 妈/麻/马/骂 apart by ear alone, with no pinyin in front of you.",
    evidence: "80%+ on a forced-choice tone test, 2 options, unseen syllables, 3 different talkers.",
    hours: 8,
    inputHours: 6,
    requires: [],
    remediate: [],
    hooks: ["You want to stop guessing and start hearing."],
  },
  {
    id: "sound.tones-talkers",
    domain: "sound",
    tier: 2,
    title: "Hear tones across talkers",
    can: "Identify a tone in a voice you have never heard, including a woman's and an older man's.",
    evidence: "80%+ on 4-option tone identification across at least 6 unfamiliar talkers.",
    hours: 14,
    inputHours: 12,
    requires: ["sound.tones-isolated"],
    remediate: [
      {
        id: "sound.tones-isolated",
        because:
          "If a new voice makes your accuracy drop, the problem is that your ear is tuned to one speaker's voice, not a lack of practice.",
      },
    ],
    hooks: ["High-variability training: the effect size here is one of the largest in the literature."],
  },
  {
    id: "sound.connected-speech",
    domain: "sound",
    tier: 3,
    title: "Hear tones in connected speech",
    can: "Follow tone changes across a phrase: third-tone sandhi, 一 and 不 shifting, neutral-tone reduction.",
    evidence: "Transcribe the tones of an unseen 8-syllable phrase at natural speed, 75%+ correct.",
    hours: 24,
    inputHours: 40,
    requires: ["sound.tones-talkers"],
    remediate: [
      {
        id: "sound.tones-talkers",
        because:
          "Tone-change mistakes in phrases usually mean you have only heard one speaker so far. A single syllable is easier to hear than the same syllable inside a sentence.",
      },
    ],
    hooks: ["This is the milestone that makes television start to sound like words."],
  },
  {
    id: "sound.fast-speech",
    domain: "sound",
    tier: 4,
    title: "Parse fast, unrehearsed speech",
    can: "Pick out individual words from continuous speech at native speed, without a transcript.",
    evidence: "Shadow a 30-second unscripted clip and match syllable count within 10%.",
    hours: 40,
    inputHours: 120,
    requires: ["sound.connected-speech"],
    remediate: [
      {
        id: "sound.connected-speech",
        because:
          "Losing word boundaries at speed is almost always about swallowed and shortened syllables, not a small vocabulary.",
      },
    ],
    hooks: ["Podcasts become usable here, which is where the hours start to come for free."],
  },

  // --------------------------------------------------------------- script ---
  {
    id: "script.char-100",
    domain: "script",
    tier: 1,
    title: "Recognise 100 characters",
    can: "Read the highest-frequency characters on a sign, a menu, or a chat message.",
    evidence: "Read 100 characters aloud with correct pinyin and a usable gloss, 90%+.",
    hours: 12,
    inputHours: 8,
    requires: [],
    remediate: [],
    hooks: ["Your own name, written properly."],
  },
  {
    id: "script.char-600",
    domain: "script",
    tier: 2,
    title: "Recognise 600 characters by component",
    can: "Break an unseen character into radical and phonetic parts, and guess its meaning domain.",
    evidence: "Decompose 20 unseen characters into components; name the semantic radical of 18.",
    hours: 30,
    inputHours: 20,
    requires: ["script.char-100"],
    remediate: [
      {
        id: "script.char-100",
        because:
          "If components feel arbitrary, the base characters were memorised as pictures rather than as parts.",
      },
    ],
    hooks: ["The moment character learning stops being rote."],
  },
  {
    id: "script.char-1800",
    domain: "script",
    tier: 3,
    title: "Recognise 1,800 characters",
    can: "Read a news paragraph aloud and infer the meaning of an unfamiliar compound from its parts.",
    evidence: "Read an unseen 150-character news item, 95% of characters recognised, 80% of compounds glossed.",
    hours: 80,
    inputHours: 60,
    requires: ["script.char-600"],
    remediate: [
      {
        id: "script.char-600",
        because:
          "Stalling at 600 is usually because characters are learned one at a time instead of by their sound families.",
      },
    ],
    hooks: ["Enough to read the headlines on any Chinese news site."],
  },
  {
    id: "script.char-3500",
    domain: "script",
    tier: 4,
    title: "Recognise 3,500 characters",
    can: "Read unadapted literary prose with a dictionary only for rarities.",
    evidence: "Read a page of a modern novel with under 3% unknown characters.",
    hours: 180,
    inputHours: 200,
    requires: ["script.char-1800"],
    remediate: [
      {
        id: "script.char-1800",
        because:
          "The tail of the character distribution is sparse and irregular. More of the same flashcards stops working; reading is what closes it.",
      },
    ],
    hooks: ["Novels, essays, and the long tail of literary vocabulary."],
  },
  {
    id: "script.write-300",
    domain: "script",
    tier: 3,
    title: "Handwrite 300 characters from memory",
    can: "Produce a short note by hand with correct stroke order, without copying.",
    evidence: "Write 30 characters from dictation, 90% with correct stroke order and no reference.",
    hours: 60,
    inputHours: 0,
    requires: ["script.char-600"],
    remediate: [
      {
        id: "script.char-600",
        because:
          "Not being able to write usually means you can recognise a character but have not yet produced it from memory. Recognise more first; write fewer, better.",
      },
    ],
    hooks: ["Exams, forms, and the pleasure of a pen that behaves."],
  },
  {
    id: "script.cursive",
    domain: "script",
    tier: 4,
    title: "Read fast handwriting and cursive",
    can: "Read a handwritten note or a whiteboard written at speed.",
    evidence: "Transcribe a 50-character handwritten note, 85%+ correct.",
    hours: 40,
    inputHours: 5,
    requires: ["script.char-1800", "script.write-300"],
    remediate: [
      {
        id: "script.write-300",
        because:
          "You cannot read a shortcut you have never written. Shortened strokes look random until your hand knows the full form.",
      },
    ],
    hooks: ["Real notes, real whiteboards, real menus written by hand."],
  },

  // -------------------------------------------------------------- lexicon ---
  {
    id: "lexicon.500",
    domain: "lexicon",
    tier: 1,
    title: "500 words in use",
    can: "Order food, give directions, and describe your day with 500 words.",
    evidence: "Produce 40 of the 500 in a spoken task without prompting; recognise 90% in reading.",
    hours: 30,
    inputHours: 25,
    requires: ["script.char-100"],
    remediate: [],
    hooks: ["Enough to be polite and understood, which is the first real win."],
  },
  {
    id: "lexicon.1500",
    domain: "lexicon",
    tier: 2,
    title: "1,500 words in use",
    can: "Handle daily transactions and narrate a past event with connected sentences.",
    evidence: "Sustain a 3-minute conversation on a familiar topic without switching to English.",
    hours: 55,
    inputHours: 60,
    requires: ["lexicon.500", "script.char-600"],
    remediate: [
      {
        id: "lexicon.500",
        because:
          "Words that will not stick are usually words you have never met in context. Recognition without a sentence is fragile.",
      },
    ],
    hooks: ["The point where conversation stops being a performance."],
  },
  {
    id: "lexicon.4000",
    domain: "lexicon",
    tier: 3,
    title: "4,000 words in use",
    can: "Discuss work, opinion, and news with range, including common collocations.",
    evidence: "95%+ coverage of a graded news article; 20 target collocations used correctly in speech.",
    hours: 130,
    inputHours: 200,
    requires: ["lexicon.1500", "script.char-1800"],
    remediate: [
      {
        id: "lexicon.1500",
        because:
          "Below 4,000 words the limiting factor is almost always coverage, not strategy. Reading easier text wider beats reading harder text slower.",
      },
    ],
    hooks: ["Enough for HSK 6 and a real job, roughly."],
  },
  {
    id: "lexicon.9000",
    domain: "lexicon",
    tier: 4,
    title: "9,000 words including idiom",
    can: "Read unadapted prose and follow commentary where the vocabulary is not simplified.",
    evidence: "98% coverage of a long-form essay; 60 chengyu recognised in context.",
    hours: 320,
    inputHours: 600,
    requires: ["lexicon.4000", "script.char-3500"],
    remediate: [
      {
        id: "script.char-3500",
        because:
          "At this level new words are mostly new characters in old combinations. Character coverage before word count.",
      },
    ],
    hooks: ["The vocabulary of an educated adult, minus the literary tail."],
  },
  {
    id: "lexicon.20000",
    domain: "lexicon",
    tier: 5,
    title: "20,000 words, including the literary tail",
    can: "Read classical-inflected modern prose and recognise allusions without a note.",
    evidence: "Read an essay with classical quotations, identify each allusion's source text.",
    hours: 700,
    inputHours: 1_400,
    requires: ["lexicon.9000", "reading.literature", "culture.novels"],
    remediate: [
      {
        id: "reading.literature",
        because:
          "The last 10,000 words are not learnable as a list. They arrive from reading, in frequency order, over years.",
      },
    ],
    hooks: ["This is the vocabulary of someone who reads for pleasure, not for class."],
  },

  // -------------------------------------------------------------- grammar ---
  {
    id: "grammar.core",
    domain: "grammar",
    tier: 2,
    title: "Core sentence grammar",
    can: "Build correct basic sentences: word order, measure words, questions, negation.",
    evidence: "Produce 20 sentences from prompts with no word-order errors.",
    hours: 22,
    inputHours: 15,
    requires: ["lexicon.500"],
    remediate: [],
    hooks: ["Stop translating English word order into Chinese."],
  },
  {
    id: "grammar.aspect",
    domain: "grammar",
    tier: 2,
    title: "Aspect, not tense",
    can: "Use 了, 过 and 着 for what they actually mark, without treating them as past tense.",
    evidence: "Choose the right aspect marker in 20 unseen contexts, 85%+.",
    hours: 18,
    inputHours: 20,
    requires: ["grammar.core"],
    remediate: [
      {
        id: "grammar.core",
        because:
          "Aspect errors usually start as a translation habit. If you are mapping 了 to '-ed', the core frame is still English.",
      },
    ],
    hooks: ["The single biggest source of 'why does this sound wrong'."],
  },
  {
    id: "grammar.complements",
    domain: "grammar",
    tier: 3,
    title: "Complements of result, direction and possibility",
    can: "Say what happened as a result, which way it went, and whether it could be done.",
    evidence: "Rewrite 15 sentences using the right complement; narrate a sequence using directionals.",
    hours: 35,
    inputHours: 40,
    requires: ["grammar.aspect", "lexicon.1500"],
    remediate: [
      {
        id: "grammar.aspect",
        because:
          "Complements say how something turned out; aspect says how the speaker views it. Without that difference, complements look like random endings.",
      },
    ],
    hooks: ["The grammar that makes you sound like a person rather than a phrasebook."],
  },
  {
    id: "grammar.bei",
    domain: "grammar",
    tier: 3,
    title: "把 and 被 constructions",
    can: "Front a known object and describe an affected subject without collapsing the sentence.",
    evidence: "Convert 15 sentences into 把/被 forms and explain when each is preferred.",
    hours: 22,
    inputHours: 25,
    requires: ["grammar.complements"],
    remediate: [
      {
        id: "grammar.complements",
        because:
          "把 sentences fail when the verb has no result or endpoint. The ending is doing the work, not the 把.",
      },
    ],
    hooks: ["The construction that separates 'textbook Chinese' from real speech."],
  },
  {
    id: "grammar.formal",
    domain: "grammar",
    tier: 4,
    title: "Written and classical register",
    can: "Read formal prose and recognise 文言 patterns quoted inside modern writing.",
    evidence: "Annotate 10 classical constructions in a modern essay and paraphrase each.",
    hours: 70,
    inputHours: 120,
    requires: ["grammar.bei", "lexicon.4000"],
    remediate: [
      {
        id: "lexicon.4000",
        because:
          "Classical grammar is mostly recognisable once the small linking words are known. The bottleneck is vocabulary, not sentence structure.",
      },
    ],
    hooks: ["Newspaper editorials and anything written before 1920."],
  },

  // -------------------------------------------------------------- reading ---
  {
    id: "reading.sentences",
    domain: "reading",
    tier: 2,
    title: "Read graded sentences at 95% coverage",
    can: "Read short graded passages without stopping to look things up.",
    evidence: "Read 300 characters of graded text in 4 minutes, 90% comprehension.",
    hours: 20,
    inputHours: 30,
    requires: ["lexicon.500", "grammar.core"],
    remediate: [
      {
        id: "lexicon.500",
        because:
          "Stopping every sentence is a coverage problem. Graded text exists so that 95% is achievable; use it.",
      },
    ],
    hooks: ["The first time reading feels like reading."],
  },
  {
    id: "reading.input",
    domain: "reading",
    tier: 2,
    title: "Finish graded reading at 95% coverage",
    can: "Finish a ranked reading item without leaving the page for a dictionary, at the band being studied.",
    evidence: "Finish one graded reading item measured at 95%+ known-word coverage for its band.",
    hours: 12,
    inputHours: 30,
    requires: ["reading.sentences"],
    remediate: [
      {
        id: "lexicon.500",
        because:
          "If a queued item still needs the dictionary, the queue is ahead of the vocabulary rather than the reader being lazy.",
      },
    ],
    hooks: ["The queue says you are ready, and this time it is right."],
  },
  {
    id: "reading.news",
    domain: "reading",
    tier: 3,
    title: "Read a news item unaided",
    can: "Read a 400-character news report and summarise it in Chinese.",
    evidence: "Summarise an unseen report in 5 sentences, 85% of key facts present.",
    hours: 45,
    inputHours: 80,
    requires: ["reading.sentences", "lexicon.1500", "grammar.aspect"],
    remediate: [
      {
        id: "lexicon.1500",
        because:
          "News vocabulary is narrow and repetitive. If it feels impossible, the fix is 300 news-specific words, not a new reading strategy.",
      },
    ],
    hooks: ["Headlines stop being decoration."],
  },
  {
    id: "reading.longform",
    domain: "reading",
    tier: 4,
    title: "Read long-form prose at 98% coverage",
    can: "Read a 3,000-character essay in one sitting and follow the argument.",
    evidence: "Summarise the structure of an unseen essay, including its conclusion and what it argues against.",
    hours: 90,
    inputHours: 250,
    requires: ["reading.news", "lexicon.4000", "grammar.complements"],
    remediate: [
      {
        id: "lexicon.4000",
        because:
          "Long-form failure is almost always coverage below 98%. Speed is not the problem; unknown words are.",
      },
    ],
    hooks: ["Magazine journalism, and the pleasure of a long argument."],
  },
  {
    id: "reading.literature",
    domain: "reading",
    tier: 4,
    title: "Read modern literature",
    can: "Read a contemporary novel for plot, not for practice.",
    evidence: "Read 20 pages of an unadapted novel and describe the characters and one theme.",
    hours: 220,
    inputHours: 500,
    requires: ["reading.longform", "lexicon.9000"],
    remediate: [
      {
        id: "lexicon.9000",
        because:
          "Literature's hard part is not syntax. It is the 3% of words that carry the whole atmosphere.",
      },
    ],
    hooks: ["鲁迅, 余华, 莫言, 金庸 — whichever door you want."],
  },
  {
    id: "reading.classical",
    domain: "reading",
    tier: 5,
    title: "Read classical Chinese with commentary",
    can: "Read a short 文言 passage and follow a modern commentary on it.",
    evidence: "Translate 100 characters of classical prose, then explain the commentator's point.",
    hours: 450,
    inputHours: 700,
    requires: ["reading.literature", "grammar.formal"],
    remediate: [
      {
        id: "grammar.formal",
        because:
          "Classical Chinese is a different grammar with a small vocabulary used with terrifying precision. Guessing from modern meaning produces confident nonsense.",
      },
    ],
    hooks: ["《论语》, 《史记》, and every quotation your teachers never explained."],
  },

  // ------------------------------------------------------------ listening ---
  {
    id: "listening.slow",
    domain: "listening",
    tier: 2,
    title: "Follow slow, scripted audio",
    can: "Understand a 2-minute slow dialogue on a familiar topic.",
    evidence: "Answer 8 of 10 comprehension questions on unseen slow audio.",
    hours: 18,
    inputHours: 60,
    requires: ["sound.tones-talkers"],
    remediate: [
      {
        id: "sound.tones-talkers",
        because:
          "If slow audio still fails, the syllables are not being resolved. Speed is not the issue yet.",
      },
    ],
    hooks: ["Graded listening, at last, without subtitles as a crutch."],
  },
  {
    id: "listening.dialogue",
    domain: "listening",
    tier: 3,
    title: "Follow natural-speed dialogue",
    can: "Follow a two-person conversation at normal speed between native speakers.",
    evidence: "Summarise an unseen 3-minute podcast conversation, 80% of points captured.",
    hours: 50,
    inputHours: 180,
    requires: ["listening.slow", "lexicon.1500", "sound.connected-speech"],
    remediate: [
      {
        id: "sound.connected-speech",
        because:
          "At normal speed, the missing pieces are reduced syllables. Turning the volume up will not recover them.",
      },
      {
        id: "lexicon.1500",
        because:
          "Half of 'I could not hear it' is 'I did not know the word'. Check the transcript before assuming a hearing problem.",
      },
    ],
    hooks: ["Podcasts between two people, which is most of the internet."],
  },
  {
    id: "listening.news",
    domain: "listening",
    tier: 3,
    title: "Follow a news broadcast",
    can: "Follow a CCTV news segment and state the who, what and where.",
    evidence: "Answer 6 questions on an unseen 2-minute broadcast, no transcript.",
    hours: 60,
    inputHours: 200,
    requires: ["listening.dialogue", "sound.connected-speech", "lexicon.1500"],
    remediate: [
      {
        id: "sound.connected-speech",
        because:
          "Broadcast Chinese is fast but clean. Trouble here is rhythm and tone changes, not background noise.",
      },
      {
        id: "lexicon.1500",
        because:
          "News has a fixed register of about 500 recurrent words. Learn those before blaming speed.",
      },
    ],
    hooks: ["The evening news as study material instead of background noise."],
  },
  {
    id: "listening.unscripted",
    domain: "listening",
    tier: 4,
    title: "Follow unscripted speech",
    can: "Follow an interview with interruptions, false starts and overlapping speakers.",
    evidence: "Track who said what in a 5-minute panel discussion, and reproduce two positions.",
    hours: 90,
    inputHours: 500,
    requires: ["listening.news", "sound.fast-speech", "lexicon.4000"],
    remediate: [
      {
        id: "sound.fast-speech",
        because:
          "Scripted speech comes with clear word boundaries. Unscripted speech asks you to find them in real time, which is a separate skill.",
      },
    ],
    hooks: ["Talk shows, interviews, and the way people actually argue."],
  },
  {
    id: "listening.accented",
    domain: "listening",
    tier: 5,
    title: "Follow regional accents",
    can: "Understand Mandarin spoken by speakers with strong regional influence.",
    evidence: "Follow a 3-minute clip from a non-Beijing speaker, 75%+ comprehension.",
    hours: 80,
    inputHours: 400,
    requires: ["listening.unscripted", "lexicon.9000"],
    remediate: [
      {
        id: "sound.fast-speech",
        because:
          "Accent trouble usually means your ear is tuned to one region. Hearing more voices fixes it faster than studying.",
      },
    ],
    hooks: ["The whole country, not just the capital."],
  },

  // ------------------------------------------------------------- speaking ---
  {
    id: "speaking.survival",
    domain: "speaking",
    tier: 1,
    title: "Be understood in daily transactions",
    can: "Order, ask directions, and answer basic questions with intelligible tones.",
    evidence: "8-minute roleplay with a stranger, no English, understood without repetition.",
    hours: 16,
    inputHours: 10,
    requires: ["sound.tones-isolated"],
    remediate: [
      {
        id: "sound.tones-isolated",
        because:
          "If you are consistently misunderstood, the cause is usually tone production, not grammar. Fix perception before drilling output.",
      },
    ],
    hooks: ["Getting through a day in Chinese."],
  },
  {
    id: "speaking.monologue",
    domain: "speaking",
    tier: 2,
    title: "Narrate and describe for two minutes",
    can: "Talk for two minutes about your week with connected sentences and correct aspect.",
    evidence: "Recorded 2-minute monologue, 90 seconds continuous, aspect markers used correctly 80%+.",
    hours: 40,
    inputHours: 50,
    requires: ["speaking.survival", "lexicon.500", "grammar.core"],
    remediate: [
      {
        id: "grammar.aspect",
        because:
          "Long monologues collapse at the point where the timeline gets complicated. It is an aspect problem wearing a fluency costume.",
      },
    ],
    hooks: ["Holding the floor, not just answering."],
  },
  {
    id: "speaking.transactional",
    domain: "speaking",
    tier: 3,
    title: "Handle real conversation and repair",
    can: "Ask for clarification, paraphrase around a missing word, and recover from a misunderstanding.",
    evidence: "10-minute unscripted conversation where you use repair strategies at least twice, successfully.",
    hours: 70,
    inputHours: 120,
    requires: ["speaking.monologue", "listening.dialogue", "grammar.aspect"],
    remediate: [
      {
        id: "listening.dialogue",
        because:
          "Most conversation breakdowns are comprehension failures, not production failures. Learn to hear before learning to say more.",
      },
    ],
    hooks: ["The skill that makes conversation survivable rather than scripted."],
  },
  {
    id: "speaking.argumentative",
    domain: "speaking",
    tier: 4,
    title: "Argue, qualify and switch register",
    can: "Disagree politely, concede a point, and shift between casual and formal speech.",
    evidence: "15-minute debate: state a position, concede a counterpoint, and close with a recommendation.",
    hours: 200,
    inputHours: 400,
    requires: ["speaking.transactional", "listening.news", "lexicon.4000", "grammar.bei"],
    remediate: [
      {
        id: "listening.unscripted",
        because:
          "Argument fails because you cannot follow the reply fast enough to answer it, not because you lack vocabulary.",
      },
    ],
    hooks: ["Being taken seriously in a meeting."],
  },

  // -------------------------------------------------------------- writing ---
  {
    id: "writing.type",
    domain: "writing",
    tier: 2,
    title: "Type with the right character",
    can: "Type a message in pinyin and select the correct character, including 的/得/地.",
    evidence: "Type 150 characters from dictation and correct the homophone errors yourself.",
    hours: 18,
    inputHours: 15,
    requires: ["lexicon.500"],
    remediate: [
      {
        id: "lexicon.500",
        because:
          "Picking the wrong character from the pinyin list is a recognition gap. If you cannot tell the candidates apart, no keyboard layout helps.",
      },
    ],
    hooks: ["Texting, which is most writing most people do."],
  },
  {
    id: "writing.message",
    domain: "writing",
    tier: 2,
    title: "Write a coherent 200-character message",
    can: "Write a short message or social post with a clear beginning, middle and end.",
    evidence: "Write a 200-character message that a native speaker edits only for style, not for grammar.",
    hours: 24,
    inputHours: 25,
    requires: ["writing.type", "grammar.aspect"],
    remediate: [
      {
        id: "grammar.aspect",
        because:
          "Written narration exposes aspect choices that speech lets you gloss over.",
      },
    ],
    hooks: ["Being understood in writing, not just in speech."],
  },
  {
    id: "writing.essay",
    domain: "writing",
    tier: 4,
    title: "Write an 800-character structured essay",
    can: "Write an argument with paragraphs, connectives and an explicit conclusion.",
    evidence: "800-character essay on an unseen prompt, graded for structure and connective range.",
    hours: 90,
    inputHours: 150,
    requires: ["writing.message", "grammar.complements", "reading.news"],
    remediate: [
      {
        id: "reading.longform",
        because:
          "You cannot write a register you have not read. The connective range comes from reading editorials, not from a grammar table.",
      },
    ],
    hooks: ["Exams, applications, and being taken seriously in writing."],
  },
  {
    id: "writing.literary",
    domain: "writing",
    tier: 5,
    title: "Write in a literary register",
    can: "Imitate a prose style deliberately, including classical quotation where it belongs.",
    evidence: "Write a 500-character pastiche of a named author and defend each stylistic choice.",
    hours: 300,
    inputHours: 500,
    requires: ["writing.essay", "reading.literature", "grammar.formal"],
    remediate: [
      {
        id: "reading.classical",
        because:
          "Literary imitation is a quotation problem before it is a style problem. You need the sources in memory.",
      },
    ],
    hooks: ["Writing something a native reader would call good, not correct."],
  },

  // -------------------------------------------------------------- culture ---
  {
    id: "culture.chengyu-50",
    domain: "culture",
    tier: 2,
    title: "Fifty chengyu with their stories",
    can: "Use 50 four-character idioms correctly and explain the story behind each.",
    evidence: "Use 20 in conversation at the right moment; narrate 10 origin stories.",
    hours: 22,
    inputHours: 20,
    requires: ["lexicon.1500"],
    remediate: [
      {
        id: "lexicon.1500",
        because:
          "A chengyu is four characters of old written Chinese. Without the base vocabulary they are arbitrary strings.",
      },
    ],
    hooks: ["The phrases everyone quotes and nobody explains."],
  },
  {
    id: "culture.chengyu-300",
    domain: "culture",
    tier: 3,
    title: "Three hundred chengyu and their allusions",
    can: "Recognise an idiom in running text and know which historical text it comes from.",
    evidence: "Identify source text and modern usage for 50 unseen idioms in context.",
    hours: 70,
    inputHours: 100,
    requires: ["culture.chengyu-50", "lexicon.4000"],
    remediate: [
      {
        id: "reading.news",
        because:
          "Idioms appear in editorials and commentary, where they carry the argument. Reading is the retrieval practice.",
      },
    ],
    hooks: ["Following a Chinese op-ed without missing the point."],
  },
  {
    id: "culture.poetry",
    domain: "culture",
    tier: 4,
    title: "Read the poetry canon",
    can: "Read Tang and Song poems with the tonal and imagistic conventions intact.",
    evidence: "Read 20 poems from the canon unaided, and explain two images in each.",
    hours: 140,
    inputHours: 250,
    requires: ["culture.chengyu-50", "reading.literature"],
    remediate: [
      {
        id: "reading.literature",
        because:
          "Poetry compresses grammar. If modern literary prose is still slow, the poems will be opaque for the wrong reasons.",
      },
    ],
    hooks: ["Three hundred poems, and the four lines everyone knows."],
  },
  {
    id: "culture.novels",
    domain: "culture",
    tier: 5,
    title: "The Four Great Novels and the canon around them",
    can: "Read a classic novel with commentary and follow the intertextual jokes.",
    evidence: "Read 100 pages of 红楼梦 with commentary and explain three allusions unaided.",
    hours: 350,
    inputHours: 700,
    requires: ["reading.literature", "culture.chengyu-300"],
    remediate: [
      {
        id: "culture.chengyu-300",
        because:
          "The novels are saturated with allusion. Missing the idiom means missing the joke, and the joke is the plot.",
      },
    ],
    hooks: ["红楼梦, 西游记, 水浒传, 三国演义 — the shared reference pool of a civilisation."],
  },

  // ------------------------------------------------------------------ exam ---
  {
    id: "exam.mock",
    // Assessment is its own domain rather than filed under reading: passing a
    // paper measures comprehension across three skills, and counting it as
    // reading progress would inflate a domain the paper does not train.
    domain: "exam",
    tier: 2,
    title: "Pass a full, timed mock paper",
    can: "Sit a scaled three-skill paper in one session, keep to the section clocks, and reach the exam's 60% pass mark.",
    evidence:
      "Complete a fixed mock paper at one band, with every section locked by its clock, and score at least 60%. The paper is scaled: the proportions are the real exam's, the length is not, and it is not an official paper.",
    hours: 4,
    inputHours: 2,
    requires: ["script.char-100", "sound.tones-isolated"],
    remediate: [
      {
        id: "listening.slow",
        because:
          "A full paper lost in listening is usually a decoding problem, not stamina. The section score names where the minutes went; slow recorded dialogue is the repair.",
      },
    ],
    hooks: ["One sitting that tells you where you actually are, instead of a shelf of half-finished drills."],
  },
];
