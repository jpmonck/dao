/**
 * Mastra Core - Custom AI Agent Framework
 * 
 * A flexible agent framework for building conversational AI agents
 * with support for multiple LLM providers (DeepSeek, OpenAI, etc.)
 */

export interface AgentConfig {
  model: string;
  apiKey: string;
  baseURL?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatResponse {
  text: string;
  metadata?: {
    translation?: string;
    feedback?: {
      suggestions?: string[];
      corrections?: string[];
    };
    [key: string]: any;
  };
}

export interface Agent {
  chat(message: string, history?: Message[]): Promise<ChatResponse>;
  analyze(data: any, analysisType?: string): Promise<any>;
}

/**
 * Base Agent class that can be extended for specific providers
 */
export abstract class BaseAgent implements Agent {
  protected config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
  }

  abstract chat(message: string, history?: Message[]): Promise<ChatResponse>;
  abstract analyze(data: any, analysisType?: string): Promise<any>;

  protected formatMessages(
    message: string,
    history?: Message[],
    systemPrompt?: string
  ): Message[] {
    const messages: Message[] = [];

    // Add system prompt if provided
    if (systemPrompt || this.config.systemPrompt) {
      messages.push({
        role: 'system',
        content: systemPrompt || this.config.systemPrompt || '',
      });
    }

    // Add conversation history
    if (history && history.length > 0) {
      messages.push(...history);
    }

    // Add current user message
    messages.push({
      role: 'user',
      content: message,
    });

    return messages;
  }
}

