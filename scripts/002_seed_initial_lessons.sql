-- Seed some initial beginner lessons with different speaking styles
INSERT INTO public.lessons (title, description, level, lesson_type, speaking_style, content, order_index) VALUES
(
  'Basic Greetings - Formal',
  'Learn formal greetings used in business and official settings',
  'beginner',
  'conversation',
  'formal',
  '{
    "phrases": [
      {"chinese": "您好", "pinyin": "nín hǎo", "english": "Hello (formal)", "audio_key": "nin_hao_formal"},
      {"chinese": "早上好", "pinyin": "zǎoshang hǎo", "english": "Good morning", "audio_key": "zaoshang_hao"},
      {"chinese": "很高兴见到您", "pinyin": "hěn gāoxìng jiàndào nín", "english": "Pleased to meet you (formal)", "audio_key": "gaoxing_jiandao_nin"}
    ],
    "context": "Use these greetings in professional settings, with elders, or when meeting someone for the first time."
  }',
  1
),
(
  'Basic Greetings - Casual',
  'Learn casual greetings for friends and peers',
  'beginner',
  'conversation',
  'casual',
  '{
    "phrases": [
      {"chinese": "你好", "pinyin": "nǐ hǎo", "english": "Hello", "audio_key": "ni_hao"},
      {"chinese": "嗨", "pinyin": "hāi", "english": "Hi", "audio_key": "hai"},
      {"chinese": "最近怎么样", "pinyin": "zuìjìn zěnmeyàng", "english": "How have you been?", "audio_key": "zuijin_zenmeyang"}
    ],
    "context": "Use these with friends, classmates, or people your age."
  }',
  2
),
(
  'Ordering Food - Auntie Style',
  'Learn how to order food the way friendly local aunties do',
  'beginner',
  'conversation',
  'auntie',
  '{
    "phrases": [
      {"chinese": "老板，来一份炒饭", "pinyin": "lǎobǎn, lái yī fèn chǎofàn", "english": "Boss, one fried rice please", "audio_key": "laoboan_chaofan"},
      {"chinese": "这个多少钱呀", "pinyin": "zhège duōshao qián ya", "english": "How much is this?", "audio_key": "duoshao_qian_ya"},
      {"chinese": "便宜点儿吧", "pinyin": "piányi diǎnr ba", "english": "Make it cheaper", "audio_key": "pianyi_dianr"}
    ],
    "context": "Friendly, familiar way of speaking at local restaurants and markets."
  }',
  3
),
(
  'Slang and Teen Talk',
  'Learn how young people speak in Beijing',
  'intermediate',
  'conversation',
  'teen',
  '{
    "phrases": [
      {"chinese": "太酷了", "pinyin": "tài kù le", "english": "So cool!", "audio_key": "tai_ku_le"},
      {"chinese": "绝了", "pinyin": "jué le", "english": "Amazing/Awesome", "audio_key": "jue_le"},
      {"chinese": "我去", "pinyin": "wǒ qù", "english": "OMG/Wow (surprise)", "audio_key": "wo_qu"}
    ],
    "context": "Popular expressions among young people and on social media."
  }',
  4
);
