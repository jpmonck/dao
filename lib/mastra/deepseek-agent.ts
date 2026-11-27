/**
 * DeepSeek Agent Implementation
 * 
 * Integrates with DeepSeek API for conversational AI and reasoning
 */

import { BaseAgent, AgentConfig, Message, ChatResponse } from './core';

export interface DeepSeekChatResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class DeepSeekAgent extends BaseAgent {
  private baseURL = 'https://api.deepseek.com/v1';

  constructor(config: AgentConfig) {
    super(config);
    if (config.baseURL) {
      this.baseURL = config.baseURL;
    }
  }

  async chat(message: string, history?: Message[]): Promise<ChatResponse> {
    const messages = this.formatMessages(message, history, this.config.systemPrompt);

    try {
      const response = await fetch(`${this.baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: messages.map(m => ({
            role: m.role,
            content: m.content,
          })),
          temperature: this.config.temperature ?? 0.7,
          max_tokens: this.config.maxTokens ?? 2000,
          stream: false,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`DeepSeek API error: ${response.status} - ${error}`);
      }

      const data: DeepSeekChatResponse = await response.json();

      if (!data.choices || data.choices.length === 0) {
        throw new Error('No response from DeepSeek API');
      }

      const content = data.choices[0].message.content;

      // Parse response to extract translation and feedback if present
      const parsed = this.parseResponse(content);

      return {
        text: parsed.text,
        metadata: {
          translation: parsed.translation,
          feedback: parsed.feedback,
          usage: data.usage,
        },
      };
    } catch (error) {
      console.error('[DeepSeek Agent] Error:', error);
      throw error;
    }
  }

  async analyze(data: any, analysisType?: string): Promise<any> {
    const analysisPrompt = this.buildAnalysisPrompt(data, analysisType);
    
    const messages: Message[] = [
      {
        role: 'system',
        content: this.config.systemPrompt || 'You are an expert language learning analyst.',
      },
      {
        role: 'user',
        content: analysisPrompt,
      },
    ];

    try {
      const response = await fetch(`${this.baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: messages.map(m => ({
            role: m.role,
            content: m.content,
          })),
          temperature: this.config.temperature ?? 0.3,
          max_tokens: this.config.maxTokens ?? 2000,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`DeepSeek API error: ${response.status} - ${error}`);
      }

      const result: DeepSeekChatResponse = await response.json();
      const content = result.choices[0].message.content;

      // Try to parse as JSON, fallback to text
      try {
        return JSON.parse(content);
      } catch {
        return { analysis: content, raw: true };
      }
    } catch (error) {
      console.error('[DeepSeek Agent] Analysis error:', error);
      throw error;
    }
  }

  /**
   * Parse the response to extract structured data
   * Handles responses that may include translation and feedback
   */
  private parseResponse(content: string): {
    text: string;
    translation?: string;
    feedback?: {
      suggestions?: string[];
      corrections?: string[];
    };
  } {
    // Try to extract translation if present (format: "Chinese (Pinyin)" - "English")
    const translationMatch = content.match(/(.+?)\s*-\s*(.+)/);
    
    // Try to extract structured feedback
    const suggestionsMatch = content.match(/Suggestions?:?\s*([^\n]+)/i);
    const correctionsMatch = content.match(/Corrections?:?\s*([^\n]+)/i);

    return {
      text: content,
      translation: translationMatch ? translationMatch[2].trim() : undefined,
      feedback: {
        suggestions: suggestionsMatch ? [suggestionsMatch[1].trim()] : undefined,
        corrections: correctionsMatch ? [correctionsMatch[1].trim()] : undefined,
      },
    };
  }

  /**
   * Build analysis prompt based on data and analysis type
   */
  private buildAnalysisPrompt(data: any, analysisType?: string): string {
    const type = analysisType || 'progress';
    
    switch (type) {
      case 'progress':
        return `Analyze this learner's progress data and provide insights:

User Profile: ${JSON.stringify(data.profile || {})}
Progress Data: ${JSON.stringify(data.progressData || [])}
Recent Sessions: ${JSON.stringify(data.recentSessions || [])}

Provide:
1. Overall progress assessment
2. Strengths and weaknesses
3. Personalized recommendations
4. Next steps

Format as JSON with keys: overallProgress, strengths, weaknesses, recommendations, nextSteps`;

      case 'weaknesses':
        return `Identify specific weaknesses in this learner's Mandarin:

${JSON.stringify(data, null, 2)}

Provide detailed analysis of areas needing improvement.`;

      case 'recommendations':
        return `Generate personalized learning recommendations:

${JSON.stringify(data, null, 2)}

Provide specific, actionable recommendations.`;

      default:
        return `Analyze this data: ${JSON.stringify(data, null, 2)}`;
    }
  }
}

