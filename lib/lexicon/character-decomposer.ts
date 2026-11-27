/**
 * Character Decomposition Engine
 * 
 * Radical-first learning system with phonetic component recognition
 */

import { DeepSeekAgent } from '../mastra/deepseek-agent';

export interface CharacterDecomposition {
  character: string;
  radical: string;
  phonetic_component?: string;
  semantic_hint: string;
  pronunciation_hint: string;
  stroke_count: number;
  stroke_order: number[];
  etymology: string;
  historical_evolution: string[];
  mnemonic_devices: string[];
  visual_components: {
    radical: string;
    phonetic?: string;
    meaning: string;
  };
}

export interface PronunciationPattern {
  phonetic_component: string;
  common_readings: string[];
  tone_patterns: string[];
  example_characters: string[];
  reliability_score: number;
  exceptions: string[];
}

export class CharacterDecomposer {
  private agent: DeepSeekAgent;

  constructor() {
    this.agent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是中文字符分解专家，专门分析字符的结构和发音规律。

你的任务：
1. 识别部首和声旁
2. 解释语义提示
3. 分析发音规律
4. 提供记忆方法
5. 解释字源演变

格式：JSON格式，包含所有分解信息`,
      temperature: 0.5,
      maxTokens: 2000,
    });
  }

  /**
   * Decompose character
   */
  async decomposeCharacter(character: string): Promise<CharacterDecomposition> {
    const prompt = `分解这个中文字符：${character}

请提供：
1. 部首
2. 声旁（如有）
3. 语义提示
4. 发音提示
5. 笔画数
6. 字源演变
7. 记忆方法

格式：JSON`;

    try {
      const response = await this.agent.chat(prompt, []);
      return this.parseDecomposition(response.text, character);
    } catch (error) {
      console.error('[CharacterDecomposer] Error:', error);
      return this.getDefaultDecomposition(character);
    }
  }

  /**
   * Analyze pronunciation pattern
   */
  async analyzePronunciationPattern(phoneticComponent: string): Promise<PronunciationPattern> {
    const prompt = `分析声旁"${phoneticComponent}"的发音规律。

请提供：
1. 常见读音
2. 声调模式
3. 使用该声旁的字符例子
4. 可靠性评分（0-1）
5. 例外情况

格式：JSON`;

    try {
      const response = await this.agent.chat(prompt, []);
      return this.parsePronunciationPattern(response.text, phoneticComponent);
    } catch (error) {
      console.error('[CharacterDecomposer] Error:', error);
      return this.getDefaultPattern(phoneticComponent);
    }
  }

  /**
   * Find characters with same phonetic component
   */
  async findPhoneticFamily(phoneticComponent: string): Promise<string[]> {
    const prompt = `列出所有使用声旁"${phoneticComponent}"的常见汉字。

只输出字符，每行一个，不要其他内容。`;

    try {
      const response = await this.agent.chat(prompt, []);
      return response.text
        .split('\n')
        .map(line => line.trim())
        .filter(line => /^[\u4e00-\u9fa5]$/.test(line));
    } catch (error) {
      console.error('[CharacterDecomposer] Error:', error);
      return [];
    }
  }

  /**
   * Generate mnemonic device
   */
  async generateMnemonic(character: string, meaning: string): Promise<string[]> {
    const prompt = `为字符"${character}"（意思：${meaning}）创建记忆方法。

要求：
1. 视觉联想
2. 发音联想
3. 故事方法
4. 部件组合

格式：每行一个记忆方法`;

    try {
      const response = await this.agent.chat(prompt, []);
      return response.text
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .slice(0, 4);
    } catch (error) {
      console.error('[CharacterDecomposer] Error:', error);
      return [];
    }
  }

  /**
   * Parse decomposition
   */
  private parseDecomposition(text: string, character: string): CharacterDecomposition {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          character,
          radical: parsed.radical || '',
          phonetic_component: parsed.phonetic_component || parsed.phonetic,
          semantic_hint: parsed.semantic_hint || parsed.meaning_hint || '',
          pronunciation_hint: parsed.pronunciation_hint || '',
          stroke_count: parsed.stroke_count || parsed.strokes || 0,
          stroke_order: parsed.stroke_order || [],
          etymology: parsed.etymology || '',
          historical_evolution: Array.isArray(parsed.historical_evolution)
            ? parsed.historical_evolution
            : [],
          mnemonic_devices: Array.isArray(parsed.mnemonic_devices)
            ? parsed.mnemonic_devices
            : [],
          visual_components: {
            radical: parsed.radical || '',
            phonetic: parsed.phonetic_component,
            meaning: parsed.semantic_hint || '',
          },
        };
      }
    } catch (error) {
      console.error('[CharacterDecomposer] Parse error:', error);
    }

    return this.getDefaultDecomposition(character);
  }

  /**
   * Parse pronunciation pattern
   */
  private parsePronunciationPattern(text: string, phoneticComponent: string): PronunciationPattern {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          phonetic_component: phoneticComponent,
          common_readings: Array.isArray(parsed.common_readings)
            ? parsed.common_readings
            : [],
          tone_patterns: Array.isArray(parsed.tone_patterns)
            ? parsed.tone_patterns
            : [],
          example_characters: Array.isArray(parsed.example_characters)
            ? parsed.example_characters
            : [],
          reliability_score: parsed.reliability_score || 0.5,
          exceptions: Array.isArray(parsed.exceptions) ? parsed.exceptions : [],
        };
      }
    } catch (error) {
      console.error('[CharacterDecomposer] Parse error:', error);
    }

    return this.getDefaultPattern(phoneticComponent);
  }

  /**
   * Get default decomposition
   */
  private getDefaultDecomposition(character: string): CharacterDecomposition {
    return {
      character,
      radical: '',
      semantic_hint: '',
      pronunciation_hint: '',
      stroke_count: 0,
      stroke_order: [],
      etymology: '',
      historical_evolution: [],
      mnemonic_devices: [],
      visual_components: {
        radical: '',
        meaning: '',
      },
    };
  }

  /**
   * Get default pattern
   */
  private getDefaultPattern(phoneticComponent: string): PronunciationPattern {
    return {
      phonetic_component: phoneticComponent,
      common_readings: [],
      tone_patterns: [],
      example_characters: [],
      reliability_score: 0.5,
      exceptions: [],
    };
  }
}

