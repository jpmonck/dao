-- Seed Initial 50 Essential Radicals
-- Foundation radicals for radical-first learning approach

INSERT INTO public.learning_radicals (radical, meaning, story_mnemonic, position_variants, common_characters, stroke_count, difficulty_level, unlocked_at_level, radical_category, pinyin, visual_description)
VALUES
  -- Level 1: Basic Radicals (Unlocked at Level 1)
  ('人', 'person', 'Looks like a person walking with two legs', '{"standalone": "人", "left": "亻"}', ARRAY['你', '他', '们', '好'], 2, 1, 1, 'body', 'rén', 'Two legs walking'),
  ('口', 'mouth', 'Square like an open mouth', '{"standalone": "口"}', ARRAY['吃', '叫', '说', '话'], 3, 1, 1, 'body', 'kǒu', 'Square opening'),
  ('手', 'hand', 'Fingers extending from palm', '{"standalone": "手", "left": "扌"}', ARRAY['打', '拿', '把', '找'], 4, 1, 1, 'body', 'shǒu', 'Hand with fingers'),
  ('日', 'sun', 'Round sun with a dot inside', '{"standalone": "日"}', ARRAY['明', '早', '晚', '时'], 4, 1, 1, 'nature', 'rì', 'Sun with center dot'),
  ('月', 'moon', 'Crescent moon shape', '{"standalone": "月"}', ARRAY['明', '朋', '期', '有'], 4, 1, 1, 'nature', 'yuè', 'Crescent moon'),
  ('水', 'water', 'Flowing water streams', '{"standalone": "水", "left": "氵"}', ARRAY['河', '海', '洗', '流'], 4, 1, 1, 'nature', 'shuǐ', 'Flowing streams'),
  ('火', 'fire', 'Flames rising upward', '{"standalone": "火", "bottom": "灬"}', ARRAY['热', '烧', '灯', '烟'], 4, 1, 1, 'nature', 'huǒ', 'Rising flames'),
  ('木', 'tree', 'Tree with roots and branches', '{"standalone": "木", "left": "木"}', ARRAY['树', '林', '森', '桌'], 4, 1, 1, 'nature', 'mù', 'Tree structure'),
  ('金', 'metal', 'Ore in the ground with lid', '{"standalone": "金", "left": "钅"}', ARRAY['钱', '银', '铁', '钢'], 8, 1, 1, 'nature', 'jīn', 'Metal ore'),
  ('土', 'earth', 'Plant growing from soil', '{"standalone": "土", "left": "土"}', ARRAY['地', '城', '坐', '在'], 3, 1, 1, 'nature', 'tǔ', 'Soil mound'),

  -- Level 2: Common Radicals (Unlocked at Level 2)
  ('心', 'heart', 'Heart shape with vessels', '{"standalone": "心", "left": "忄", "bottom": "⺗"}', ARRAY['想', '爱', '情', '快'], 4, 2, 2, 'body', 'xīn', 'Heart shape'),
  ('目', 'eye', 'Eye with pupil', '{"standalone": "目"}', ARRAY['看', '眼', '睛', '睡'], 5, 2, 2, 'body', 'mù', 'Eye shape'),
  ('耳', 'ear', 'Ear shape', '{"standalone": "耳"}', ARRAY['听', '闻', '声'], 6, 2, 2, 'body', 'ěr', 'Ear shape'),
  ('足', 'foot', 'Foot with leg', '{"standalone": "足", "left": "⻊"}', ARRAY['跑', '跳', '路', '跟'], 7, 2, 2, 'body', 'zú', 'Foot and leg'),
  ('言', 'speech', 'Words coming from mouth', '{"standalone": "言", "left": "讠"}', ARRAY['说', '话', '语', '认'], 7, 2, 2, 'action', 'yán', 'Speech symbol'),
  ('走', 'walk', 'Person walking', '{"standalone": "走", "left": "辶"}', ARRAY['跑', '赶', '起', '超'], 7, 2, 2, 'action', 'zǒu', 'Walking person'),
  ('大', 'big', 'Person with arms spread wide', '{"standalone": "大"}', ARRAY['太', '天', '夫', '头'], 3, 2, 2, 'concept', 'dà', 'Big person'),
  ('小', 'small', 'Three small dots', '{"standalone": "小"}', ARRAY['少', '尖', '尘'], 3, 2, 2, 'concept', 'xiǎo', 'Small dots'),
  ('女', 'woman', 'Person kneeling', '{"standalone": "女", "left": "女"}', ARRAY['好', '妈', '她', '姐'], 3, 2, 2, 'body', 'nǚ', 'Kneeling person'),
  ('子', 'child', 'Baby wrapped in blanket', '{"standalone": "子"}', ARRAY['好', '学', '字', '孩'], 3, 2, 2, 'body', 'zǐ', 'Baby shape'),

  -- Level 3: Intermediate Radicals (Unlocked at Level 3)
  ('山', 'mountain', 'Three peaks', '{"standalone": "山", "left": "山"}', ARRAY['出', '高', '峰', '岛'], 3, 3, 3, 'nature', 'shān', 'Mountain peaks'),
  ('石', 'stone', 'Stone on ground', '{"standalone": "石", "left": "石"}', ARRAY['破', '硬', '研'], 5, 3, 3, 'nature', 'shí', 'Stone shape'),
  ('田', 'field', 'Divided farmland', '{"standalone": "田"}', ARRAY['田', '思', '男'], 5, 3, 3, 'nature', 'tián', 'Divided field'),
  ('车', 'vehicle', 'Cart with wheels', '{"standalone": "车", "left": "车"}', ARRAY['车', '转', '轻'], 4, 3, 3, 'object', 'chē', 'Cart shape'),
  ('马', 'horse', 'Horse with mane', '{"standalone": "马", "left": "马"}', ARRAY['马', '骑', '驾'], 3, 3, 3, 'animal', 'mǎ', 'Horse shape'),
  ('鸟', 'bird', 'Bird with wings', '{"standalone": "鸟", "left": "鸟"}', ARRAY['鸟', '鸡', '鸭'], 5, 3, 3, 'animal', 'niǎo', 'Bird shape'),
  ('鱼', 'fish', 'Fish with scales', '{"standalone": "鱼", "left": "鱼"}', ARRAY['鱼', '鲜'], 8, 3, 3, 'animal', 'yú', 'Fish shape'),
  ('虫', 'insect', 'Crawling insect', '{"standalone": "虫", "left": "虫"}', ARRAY['虫', '蛇', '虾'], 6, 3, 3, 'animal', 'chóng', 'Insect shape'),
  ('竹', 'bamboo', 'Bamboo stalks', '{"standalone": "竹", "top": "⺮"}', ARRAY['笔', '笑', '等'], 6, 3, 3, 'nature', 'zhú', 'Bamboo stalks'),
  ('米', 'rice', 'Rice grains', '{"standalone": "米", "left": "米"}', ARRAY['米', '粉', '粮'], 6, 3, 3, 'food', 'mǐ', 'Rice grains'),

  -- Level 4: Advanced Radicals (Unlocked at Level 4)
  ('门', 'door', 'Double doors', '{"standalone": "门"}', ARRAY['门', '问', '间'], 3, 4, 4, 'object', 'mén', 'Double doors'),
  ('户', 'door', 'Single door', '{"standalone": "户"}', ARRAY['户', '房'], 4, 4, 4, 'object', 'hù', 'Single door'),
  ('衣', 'clothing', 'Clothing on hanger', '{"standalone": "衣", "left": "衤"}', ARRAY['衣', '被', '装'], 6, 4, 4, 'object', 'yī', 'Clothing shape'),
  ('食', 'food', 'Food in container', '{"standalone": "食", "left": "饣"}', ARRAY['饭', '饮', '餐'], 9, 4, 4, 'food', 'shí', 'Food container'),
  ('刀', 'knife', 'Blade shape', '{"standalone": "刀", "right": "刂"}', ARRAY['刀', '分', '切'], 2, 4, 4, 'object', 'dāo', 'Knife blade'),
  ('力', 'power', 'Muscle flexing', '{"standalone": "力"}', ARRAY['力', '动', '加'], 2, 4, 4, 'concept', 'lì', 'Power symbol'),
  ('工', 'work', 'Tool for work', '{"standalone": "工"}', ARRAY['工', '左', '功'], 3, 4, 4, 'action', 'gōng', 'Work tool'),
  ('王', 'king', 'Jade seal', '{"standalone": "王", "left": "王"}', ARRAY['王', '玉', '现'], 4, 4, 4, 'concept', 'wáng', 'Jade seal'),
  ('贝', 'shell', 'Shell money', '{"standalone": "贝", "left": "贝"}', ARRAY['贝', '钱', '买'], 4, 4, 4, 'object', 'bèi', 'Shell shape'),
  ('见', 'see', 'Eye on person', '{"standalone": "见"}', ARRAY['见', '现', '观'], 4, 4, 4, 'action', 'jiàn', 'Eye seeing'),

  -- Level 5: Expert Radicals (Unlocked at Level 5)
  ('雨', 'rain', 'Rain falling from clouds', '{"standalone": "雨", "top": "雨"}', ARRAY['雨', '雪', '雷'], 8, 5, 5, 'nature', 'yǔ', 'Rain from clouds'),
  ('风', 'wind', 'Wind blowing', '{"standalone": "风"}', ARRAY['风', '飘'], 4, 5, 5, 'nature', 'fēng', 'Wind symbol'),
  ('电', 'electricity', 'Lightning bolt', '{"standalone": "电"}', ARRAY['电', '电', '闪'], 5, 5, 5, 'nature', 'diàn', 'Lightning'),
  ('气', 'air', 'Steam rising', '{"standalone": "气"}', ARRAY['气', '汽'], 4, 5, 5, 'nature', 'qì', 'Steam'),
  ('光', 'light', 'Light rays', '{"standalone": "光"}', ARRAY['光', '亮'], 6, 5, 5, 'nature', 'guāng', 'Light rays'),
  ('白', 'white', 'Sunrise light', '{"standalone": "白"}', ARRAY['白', '的', '百'], 5, 5, 5, 'concept', 'bái', 'White light'),
  ('黑', 'black', 'Smoke and fire', '{"standalone": "黑"}', ARRAY['黑', '暗'], 12, 5, 5, 'concept', 'hēi', 'Dark smoke'),
  ('糸', 'silk', 'A thread twisted from raw silk', '{"standalone": "糸", "left": "纟"}', ARRAY['红', '线', '纸', '织'], 6, 5, 5, 'concept', 'mì', 'Twisted silk thread'),
  ('青', 'blue-green', 'Growing plant', '{"standalone": "青"}', ARRAY['青', '清'], 8, 5, 5, 'concept', 'qīng', 'Blue-green'),
  ('黄', 'yellow', 'Yellow earth', '{"standalone": "黄"}', ARRAY['黄', '金'], 12, 5, 5, 'concept', 'huáng', 'Yellow earth')

ON CONFLICT (radical) DO NOTHING;

