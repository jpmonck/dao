/**
 * Lexicon Seeder - Nuclear Vocabulary Generation
 * 
 * Uses DeepSeek to systematically seed Chinese lexicon
 */

import { DeepSeekAgent } from '../mastra/deepseek-agent';
import { pinyin } from 'pinyin-pro';
import { RobustJSONParser } from './robust-parser';
import { EnhancedJSONParser, ParserResult } from './enhanced-parser';

export interface LexiconEntry {
  simplified: string;
  traditional?: string;
  pinyin: string;
  pinyin_tones: string;
  english_definitions: string[];
  hsk_level: number;
  frequency_rank?: number;
  word_type: string;
  radical?: string;
  stroke_count?: number;
  components?: string[];
  example_sentences: Array<{
    sentence: string;
    pinyin: string;
    translation: string;
  }>;
  cultural_notes?: string;
  tier: 1 | 2 | 3;
}

export interface VocabularyTier {
  name: string;
  count: number;
  criteria: string;
  timeframe: string;
}

export const VOCABULARY_TIERS: Record<string, VocabularyTier> = {
  tier1: {
    name: 'SURVIVAL CORE',
    count: 500,
    criteria: 'top_500_most_frequent_words',
    timeframe: 'first_2_weeks_intensive',
  },
  tier2: {
    name: 'FLUENCY ACCELERATOR',
    count: 1500,
    criteria: 'next_1500_high_frequency',
    timeframe: 'months_1-3_rapid_expansion',
  },
  tier3: {
    name: 'MASTERY LAYER',
    count: 3000,
    criteria: 'specialized_domain_vocabulary',
    timeframe: 'months_4-12_domain_specialization',
  },
};

export class LexiconSeeder {
  private agent: DeepSeekAgent;

  constructor() {
    this.agent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是中文词汇学专家，专门生成全面的中文词汇条目。

CRITICAL: 你必须返回有效的JSON数组，不能有任何其他文本。

对于每个词汇，提供：
1. 简体字和繁体字
2. 拼音（带声调和不带声调）
3. 3-5个英文定义（从最常见到最罕见）
4. HSK级别估算（1-9）
5. 现代频率排名
6. 2个例句（带拼音和英文翻译）
7. 字符分解（部首+部件）
8. 文化使用说明（如适用）

JSON格式要求：
- 返回格式必须是有效的JSON数组，以[开始，以]结束
- 所有字符串字段必须用双引号
- 不能有尾随逗号
- 不能有注释
- 确保JSON语法完全正确`,
      temperature: 0.1, // Lower temperature for more consistent JSON
      maxTokens: 4000,
    });
  }

  /**
   * Seed priority vocabulary batch
   */
  async seedVocabularyBatch(
    words: string[],
    tier: 1 | 2 | 3 = 1
  ): Promise<LexiconEntry[]> {
    const prompt = this.buildLexiconPrompt(words, tier);
    
    try {
      console.log(`      [DeepSeek] Requesting ${words.length} words...`);
      const response = await this.agent.chat(prompt, []);
      const responseText = typeof response === 'string' ? response : response.text;
      console.log(`      [DeepSeek] Response length: ${responseText.length} chars`);
      
      const parsed = this.parseLexiconResponse(responseText, tier);
      console.log(`      [DeepSeek] Parsed ${parsed.length} entries`);
      
      if (parsed.length === 0) {
        console.warn(`      ⚠️  No entries parsed! Response preview:`, responseText.substring(0, 500));
      }
      
      return parsed;
    } catch (error) {
      console.error('[LexiconSeeder] Error:', error);
      throw error;
    }
  }

  /**
   * Seed vocabulary batch with parse metadata (for monitoring)
   */
  async seedVocabularyBatchWithMetadata(
    words: string[],
    tier: 1 | 2 | 3 = 1
  ): Promise<{ entries: LexiconEntry[]; parseResult: ParserResult }> {
    const prompt = this.buildLexiconPrompt(words, tier);
    
    try {
      console.log(`      [DeepSeek] Requesting ${words.length} words...`);
      const response = await this.agent.chat(prompt, []);
      let responseText = typeof response === 'string' ? response : response.text;
      console.log(`      [DeepSeek] Response length: ${responseText.length} chars`);
      
      // Validate and clean response
      const validationResult = this.validateDeepSeekResponse(responseText, words.length);
      if (!validationResult.isValid) {
        console.warn(`      ⚠️  Response validation issues: ${validationResult.issues.join(', ')}`);
      }
      
      // Clean response
      if (responseText.includes('```json') || responseText.includes('```')) {
        responseText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      }
      
      // Remove apology text and explanations
      if (responseText.includes('抱歉') || responseText.includes('sorry') || responseText.includes('I apologize')) {
        // Try to extract JSON after apology
        const jsonMatch = responseText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          responseText = jsonMatch[0];
          console.warn(`      ⚠️  Removed apology text, extracted JSON`);
        }
      }
      
      // Remove any text before first [ or after last ]
      const firstBracket = responseText.indexOf('[');
      const lastBracket = responseText.lastIndexOf(']');
      if (firstBracket > 0 || lastBracket < responseText.length - 1) {
        if (firstBracket >= 0 && lastBracket > firstBracket) {
          responseText = responseText.substring(firstBracket, lastBracket + 1);
          console.log(`      🔧 Cleaned response: removed ${firstBracket} chars before [ and ${responseText.length - lastBracket - 1} chars after ]`);
        }
      }
      
      // Get parse result with metadata
      const parseResult: ParserResult = EnhancedJSONParser.parseDeepSeekResponse(responseText);
      
      // Normalize entries
      const entries = parseResult.entries.map((entry: any) => this.normalizeEntry(entry, tier));
      
      console.log(`      [DeepSeek] Parsed ${entries.length} entries ${parseResult.recovered ? `(${parseResult.method})` : '(direct)'}`);
      
      if (entries.length === 0) {
        console.warn(`      ⚠️  No entries parsed! Response preview:`, responseText.substring(0, 500));
        console.warn(`      ⚠️  Response end:`, responseText.substring(Math.max(0, responseText.length - 500)));
      }
      
      if (entries.length < words.length * 0.8) {
        console.warn(`      ⚠️  Only got ${entries.length}/${words.length} entries (${((entries.length / words.length) * 100).toFixed(1)}%)`);
      }
      
      return { entries, parseResult };
    } catch (error) {
      console.error('[LexiconSeeder] Error:', error);
      throw error;
    }
  }

  /**
   * Seed emergency survival vocabulary
   */
  async seedSurvivalVocabulary(): Promise<LexiconEntry[]> {
    const survivalWords = [
      // Greetings
      '你好', '谢谢', '对不起', '再见', '请问',
      // Survival
      '水', '食物', '帮助', '医院', '厕所', '钱',
      // Navigation
      '哪里', '这里', '那里', '左', '右', '直走',
      // Transactions
      '多少钱', '买', '卖', '贵', '便宜', '要',
      // Questions
      '什么', '谁', '为什么', '怎么', '什么时候',
      // Responses
      '是', '不是', '可以', '不可以', '好', '不好',
      // Social
      '朋友', '家', '工作', '学习', '吃', '喝', '去',
    ];

    return this.seedVocabularyBatch(survivalWords, 1);
  }

  /**
   * Seed tier vocabulary
   */
  async seedTierVocabulary(tier: 1 | 2 | 3, count: number): Promise<LexiconEntry[]> {
    // Generate word list based on tier
    const wordList = await this.generateWordList(tier, count);
    
    // Process in batches
    const batchSize = 50;
    const allEntries: LexiconEntry[] = [];

    for (let i = 0; i < wordList.length; i += batchSize) {
      const batch = wordList.slice(i, i + batchSize);
      console.log(`Processing batch ${Math.floor(i / batchSize) + 1}...`);
      
      const entries = await this.seedVocabularyBatch(batch, tier);
      allEntries.push(...entries);
      
      // Rate limiting
      await this.delay(1000);
    }

    return allEntries;
  }

  /**
   * Generate word list for tier
   */
  private async generateWordList(tier: 1 | 2 | 3, count: number): Promise<string[]> {
    const tierConfig = VOCABULARY_TIERS[`tier${tier}`];
    
    const prompt = `生成${count}个${tierConfig.name}级别的中文词汇列表。

标准：${tierConfig.criteria}
时间框架：${tierConfig.timeframe}

要求：
- 按频率排序
- 覆盖日常交流核心词汇
- 包含不同词性（名词、动词、形容词等）
- 适合${tier === 1 ? '初学者' : tier === 2 ? '中级学习者' : '高级学习者'}

格式：每行一个词，只输出词汇，不要其他内容`;

    try {
      const response = await this.agent.chat(prompt, []);
      return this.parseWordList(response.text);
    } catch (error) {
      console.error('[LexiconSeeder] Word list generation error:', error);
      return [];
    }
  }

  /**
   * Build lexicon prompt
   */
  private buildLexiconPrompt(words: string[], tier: 1 | 2 | 3): string {
    return `IMPORTANT: You are a Chinese dictionary API. Return ONLY valid JSON, no explanations.

Generate dictionary entries for these ${words.length} Chinese words: ${words.join(', ')}

Return EXACTLY this JSON structure:
[
  {
    "simplified": "string",
    "traditional": "string or null",
    "pinyin": "string with spaces",
    "pinyin_tones": "string with tone marks",
    "english_definitions": ["def1", "def2", "def3"],
    "hsk_level": number (${tier === 1 ? '1-2' : tier === 2 ? '3-4' : '5-6+'}),
    "word_type": "string",
    "radical": "string or null",
    "stroke_count": number or null,
    "components": [],
    "example_sentences": [{"sentence": "text", "pinyin": "pinyin", "translation": "translation"}],
    "cultural_notes": "string or null"
  }
]

CRITICAL RULES:
1. Return ONLY the JSON array, no other text
2. Include ALL ${words.length} requested words
3. Use proper JSON syntax (no trailing commas)
4. No apologies, no explanations, no markdown
5. Keep definitions concise (2-3 per word)
6. If you don't know a word, make a reasonable entry based on common usage
7. Start with [ and end with ]

JSON:`;
  }

  /**
   * Validate DeepSeek response
   */
  private validateDeepSeekResponse(text: string, expectedWordCount: number): { isValid: boolean; issues: string[] } {
    const issues: string[] = [];
    
    if (text.length > 8000) {
      issues.push(`Response too long: ${text.length} chars`);
    }
    if (text.includes('抱歉') || text.includes('sorry') || text.includes('I apologize')) {
      issues.push('Contains apology');
    }
    if (text.includes('```')) {
      issues.push('Contains markdown');
    }
    if (text.split('\n').length > 50) {
      issues.push('Too verbose');
    }
    if (!text.includes('[') || !text.includes(']')) {
      issues.push('Missing JSON array brackets');
    }
    
    return {
      isValid: issues.length === 0,
      issues
    };
  }

  /**
   * Parse lexicon response with enhanced error recovery
   */
  private parseLexiconResponse(text: string, tier: 1 | 2 | 3): LexiconEntry[] {
    try {
      // Use enhanced parser first
      const result: ParserResult = EnhancedJSONParser.parseDeepSeekResponse(text);
      
      if (result.entries && result.entries.length > 0) {
        const method = result.recovered ? `(${result.method})` : '(direct)';
        console.log(`   ✅ Parsed ${result.entries.length} entries ${method}`);
        return result.entries.map((entry: any) => this.normalizeEntry(entry, tier));
      }
      
      // Fallback to robust parser
      console.warn('⚠️  Enhanced parser returned empty, trying robust parser...');
      const parsed = RobustJSONParser.parseLexiconResponse(text);
      
      if (parsed && parsed.length > 0) {
        return parsed.map((entry: any) => this.normalizeEntry(entry, tier));
      }
      
      // Last resort: parse line by line
      console.warn('⚠️  Robust parser returned empty, trying text fallback...');
      return this.parseTextResponse(text, tier);
    } catch (error) {
      console.error('[LexiconSeeder] Parse error:', error);
      // Last resort: try text parsing
      return this.parseTextResponse(text, tier);
    }
  }

  /**
   * Normalize entry
   */
  private normalizeEntry(entry: any, tier: 1 | 2 | 3): LexiconEntry {
    // Clean up definitions - filter out JSON fragments and invalid strings
    let definitions: string[] = [];
    if (Array.isArray(entry.english_definitions)) {
      definitions = entry.english_definitions
        .map((d: any) => typeof d === 'string' ? d.trim() : String(d).trim())
        .filter((d: string) => d && !d.startsWith('"') && !d.includes('"simplified"'));
    } else if (entry.definitions) {
      definitions = [entry.definitions].flat()
        .map((d: any) => typeof d === 'string' ? d.trim() : String(d).trim())
        .filter((d: string) => d && !d.startsWith('"') && !d.includes('"simplified"'));
    } else if (entry.meaning) {
      const meaning = String(entry.meaning).trim();
      if (meaning && !meaning.startsWith('"') && !meaning.includes('"simplified"')) {
        definitions = [meaning];
      }
    }
    
    // Ensure we have at least one definition
    if (definitions.length === 0) {
      definitions = ['Definition needed'];
    }

    // Parse stroke_count - handle strings like "7+6" or "13"
    let strokeCount: number | undefined = undefined;
    if (entry.stroke_count || entry.strokes) {
      const strokeStr = String(entry.stroke_count || entry.strokes);
      // If it's like "7+6", sum them; otherwise parse as number
      if (strokeStr.includes('+')) {
        const sum = strokeStr.split('+')
          .map(s => parseInt(s.trim()))
          .filter(n => !isNaN(n))
          .reduce((a, b) => a + b, 0);
        strokeCount = sum > 0 ? sum : undefined;
      } else {
        const parsed = parseInt(strokeStr);
        strokeCount = !isNaN(parsed) ? parsed : undefined;
      }
    }

    // Normalize example_sentences - handle different field names
    let exampleSentences: Array<{sentence: string; pinyin: string; translation: string}> = [];
    if (Array.isArray(entry.example_sentences)) {
      exampleSentences = entry.example_sentences.map((ex: any) => ({
        sentence: ex.sentence || ex.chinese || ex.text || '',
        pinyin: ex.pinyin || '',
        translation: ex.translation || ex.english || '',
      })).filter((ex: any) => ex.sentence && ex.translation);
    }

    // Clean radical - max 5 chars, remove extra text
    let radical = entry.radical;
    if (radical) {
      // Extract just the radical character(s), remove explanations like "(人)"
      radical = String(radical)
        .replace(/\([^)]*\)/g, '') // Remove parentheses content
        .replace(/[+\s]/g, '') // Remove + and spaces
        .substring(0, 5); // Max 5 chars
      if (radical.length === 0) radical = undefined;
    }

    // Normalize word_type - convert array to string, max 20 chars
    let wordType = entry.word_type || entry.part_of_speech || 'unknown';
    if (Array.isArray(wordType)) {
      wordType = wordType.join(', ').substring(0, 20);
    } else {
      wordType = String(wordType).substring(0, 20);
    }

    // Get simplified word
    const simplified = entry.simplified || entry.word || '';
    
    // Extract pinyin - try multiple sources
    let extractedPinyin = entry.pinyin || entry.pinyin_without_tones || entry.pinyin_tones || '';
    let extractedPinyinTones = entry.pinyin_tones || entry.pinyin || entry.pinyin_without_tones || '';
    
    // If pinyin is missing, generate it from simplified characters using pinyin-pro
    if (!extractedPinyin && simplified) {
      try {
        // Generate pinyin with tones
        extractedPinyinTones = pinyin(simplified, { toneType: 'symbol', type: 'all' });
        // Generate pinyin without tones for the base field
        extractedPinyin = pinyin(simplified, { toneType: 'none', type: 'all' });
      } catch (error) {
        // If pinyin-pro fails, leave empty (will be caught by validation)
        console.warn(`[LexiconSeeder] Failed to generate pinyin for "${simplified}":`, error);
      }
    }

    return {
      simplified,
      traditional: entry.traditional,
      pinyin: extractedPinyin,
      pinyin_tones: extractedPinyinTones || extractedPinyin,
      english_definitions: definitions,
      hsk_level: entry.hsk_level || entry.hsk || this.estimateHSK(simplified, tier),
      frequency_rank: entry.frequency_rank || entry.frequency || undefined,
      word_type: wordType,
      radical: radical,
      stroke_count: strokeCount,
      components: Array.isArray(entry.components) ? entry.components : [],
      example_sentences: exampleSentences,
      cultural_notes: entry.cultural_notes || entry.cultural_context,
      tier,
    };
  }

  /**
   * Parse text response (fallback)
   */
  private parseTextResponse(text: string, tier: 1 | 2 | 3): LexiconEntry[] {
    // Try to extract any valid JSON objects/arrays from the text
    const entries: LexiconEntry[] = [];
    
    // Try to find JSON objects
    const jsonObjectMatches = text.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g);
    if (jsonObjectMatches) {
      for (const jsonStr of jsonObjectMatches) {
        try {
          const obj = JSON.parse(jsonStr);
          if (obj.simplified || obj.word) {
            entries.push(this.normalizeEntry(obj, tier));
          }
        } catch (e) {
          // Skip invalid JSON
        }
      }
    }
    
    // If we found entries, return them
    if (entries.length > 0) {
      return entries;
    }
    
    // Last resort: simple line-by-line parsing (but require pinyin)
    const lines = text.split('\n').filter(l => l.trim());
    for (const line of lines) {
      if (this.containsChinese(line)) {
        // Look for pattern: Chinese (pinyin) - definition
        const match = line.match(/([\u4e00-\u9fa5]+)\s*[（(]?([a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+)[）)]?\s*[-–—]?\s*(.+)/i);
        if (match) {
          const [, chinese, pinyin, definition] = match;
          entries.push({
            simplified: chinese,
            pinyin: pinyin || '',
            pinyin_tones: pinyin || '',
            english_definitions: [definition.trim()].filter(Boolean),
            hsk_level: this.estimateHSK(chinese, tier),
            word_type: 'unknown',
            example_sentences: [],
            tier,
          });
        }
      }
    }

    return entries.filter(e => e.pinyin && e.english_definitions.length > 0);
  }

  /**
   * Parse word list
   */
  private parseWordList(text: string): string[] {
    return text
      .split('\n')
      .map(line => line.trim())
      .filter(line => this.containsChinese(line))
      .map(line => {
        const match = line.match(/([\u4e00-\u9fa5]+)/);
        return match ? match[1] : '';
      })
      .filter(Boolean);
  }

  /**
   * Estimate HSK level
   */
  private estimateHSK(word: string, tier: 1 | 2 | 3): number {
    // Simple heuristic - in production, use actual HSK word lists
    if (tier === 1) return Math.floor(Math.random() * 2) + 1; // HSK 1-2
    if (tier === 2) return Math.floor(Math.random() * 2) + 3; // HSK 3-4
    return Math.floor(Math.random() * 2) + 5; // HSK 5-6
  }

  /**
   * Check if text contains Chinese
   */
  private containsChinese(text: string): boolean {
    return /[\u4e00-\u9fa5]/.test(text);
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

