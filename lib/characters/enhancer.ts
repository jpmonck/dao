/**
 * Character Enhancement Engine
 * 
 * Uses DeepSeek to enrich character data with definitions, components, etymology
 */

import { DeepSeekAgent } from '../mastra/deepseek-agent';

export interface CharacterEnhancement {
  definitions: Array<{
    definition: string;
    pinyin: string;
    pinyin_tones: string;
    is_primary: boolean;
  }>;
  components: {
    radical?: string;
    phonetic?: string;
    semantic?: string;
    stroke_count?: number;
  };
  etymology: string;
  mnemonic: string;
  example_words: string[];
  cultural_notes?: string;
  usage_frequency: 'common' | 'rare' | 'archaic';
}

export class CharacterEnhancer {
  private agent: DeepSeekAgent;

  constructor() {
    this.agent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是中文字符分析专家，专门提供全面的字符信息。

对于每个字符，提供：
1. 多个英文定义（从最常见到最罕见）
2. 拼音（带声调）
3. 字符分解（部首、声旁、义旁）
4. 字源演变
5. 记忆方法
6. 常用词汇
7. 文化注释

格式：严格的JSON`,
      temperature: 0.5,
      maxTokens: 3000,
    });
  }

  /**
   * Enhance character with DeepSeek
   */
  async enhanceCharacter(character: string): Promise<CharacterEnhancement> {
    const prompt = this.buildEnhancementPrompt(character);

    try {
      const response = await this.agent.chat(prompt, []);
      const text = typeof response === 'string' ? response : response.text;
      return this.parseEnhancement(text, character);
    } catch (error) {
      console.error(`[CharacterEnhancer] Error enhancing ${character}:`, error);
      return this.getDefaultEnhancement(character);
    }
  }

  /**
   * Enhance batch of characters
   */
  async enhanceBatch(
    characters: string[],
    onProgress?: (current: number, total: number) => void
  ): Promise<Map<string, CharacterEnhancement>> {
    const enhancements = new Map<string, CharacterEnhancement>();

    for (let i = 0; i < characters.length; i++) {
      const char = characters[i];
      const enhancement = await this.enhanceCharacter(char);
      enhancements.set(char, enhancement);

      if (onProgress) {
        onProgress(i + 1, characters.length);
      }

      // Rate limiting
      await this.delay(500);
    }

    return enhancements;
  }

  /**
   * Build enhancement prompt
   */
  private buildEnhancementPrompt(character: string): string {
    return `分析这个中文字符：${character}

请提供全面的信息（JSON格式）：

{
  "definitions": [
    {
      "definition": "英文定义",
      "pinyin": "pinyin",
      "pinyin_tones": "pīnyīn",
      "is_primary": true/false
    }
  ],
  "components": {
    "radical": "部首",
    "phonetic": "声旁（如有）",
    "semantic": "义旁（如有）",
    "stroke_count": 笔画数
  },
  "etymology": "字源演变说明",
  "mnemonic": "记忆方法",
  "example_words": ["常用词1", "常用词2"],
  "cultural_notes": "文化注释（如有）",
  "usage_frequency": "common/rare/archaic"
}`;
  }

  /**
   * Parse enhancement response
   */
  private parseEnhancement(text: string, character: string): CharacterEnhancement {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          definitions: Array.isArray(parsed.definitions)
            ? parsed.definitions
            : [{ definition: '', pinyin: '', pinyin_tones: '', is_primary: true }],
          components: parsed.components || {},
          etymology: parsed.etymology || '',
          mnemonic: parsed.mnemonic || '',
          example_words: Array.isArray(parsed.example_words) ? parsed.example_words : [],
          cultural_notes: parsed.cultural_notes,
          usage_frequency: parsed.usage_frequency || 'common',
        };
      }
    } catch (error) {
      console.error(`[CharacterEnhancer] Parse error for ${character}:`, error);
    }

    return this.getDefaultEnhancement(character);
  }

  /**
   * Get default enhancement
   */
  private getDefaultEnhancement(character: string): CharacterEnhancement {
    return {
      definitions: [{
        definition: 'Character definition',
        pinyin: '',
        pinyin_tones: '',
        is_primary: true,
      }],
      components: {},
      etymology: '',
      mnemonic: '',
      example_words: [],
      usage_frequency: 'common',
    };
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

