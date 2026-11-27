/**
 * Multi-Agent Teaching Orchestra
 * 
 * Coordinates multiple specialized AI agents for comprehensive teaching
 */

import { DeepSeekAgent } from '../mastra/deepseek-agent';
import type { Message } from '../mastra/core';
import { TEACHING_ORCHESTRA } from './vision';

export type SupportAgentRole = 
  | 'culturalLinguist'
  | 'newsAnalyst'
  | 'toneCoach'
  | 'grammarScientist'
  | 'slangConsultant'
  | 'businessCommunicator';

export interface AgentHandoff {
  from: string;
  to: SupportAgentRole;
  reason: string;
  context: string;
}

export class TeachingOrchestra {
  private primaryAgent: DeepSeekAgent;
  private supportAgents: Map<SupportAgentRole, DeepSeekAgent>;
  private conversationContext: Message[] = [];

  constructor(userLevel: string, speakingStyle: string) {
    // Initialize primary instructor
    this.primaryAgent = this.createPrimaryAgent(userLevel, speakingStyle);
    
    // Initialize support agents
    this.supportAgents = new Map();
    this.initializeSupportAgents(userLevel);
  }

  /**
   * Main conversation handler with automatic agent handoffs
   */
  async chat(
    message: string,
    options?: {
      triggerSupportAgent?: SupportAgentRole;
      needExplanation?: boolean;
    }
  ): Promise<{
    response: string;
    agent: string;
    handoff?: AgentHandoff;
    metaExplanation?: string;
  }> {
    // Check if support agent is needed
    if (options?.triggerSupportAgent) {
      return this.handoffToSupportAgent(message, options.triggerSupportAgent);
    }

    // Check if explanation is needed (zero-awkwardness protocol)
    if (options?.needExplanation) {
      return this.breakCharacterForExplanation(message);
    }

    // Primary agent handles conversation
    const response = await this.primaryAgent.chat(message, this.conversationContext);
    
    this.conversationContext.push(
      { role: 'user', content: message },
      { role: 'assistant', content: response.text }
    );

    return {
      response: response.text,
      agent: 'primary',
    };
  }

  /**
   * Handoff to support agent
   */
  private async handoffToSupportAgent(
    message: string,
    role: SupportAgentRole
  ): Promise<{
    response: string;
    agent: string;
    handoff: AgentHandoff;
  }> {
    const agent = this.supportAgents.get(role);
    if (!agent) {
      throw new Error(`Support agent ${role} not initialized`);
    }

    const response = await agent.chat(message, this.conversationContext);

    return {
      response: response.text,
      agent: role,
      handoff: {
        from: 'primary',
        to: role,
        reason: TEACHING_ORCHESTRA.supportAgents[role],
        context: message,
      },
    };
  }

  /**
   * Break character for explanation (zero-awkwardness protocol)
   */
  private async breakCharacterForExplanation(
    message: string
  ): Promise<{
    response: string;
    agent: string;
    metaExplanation: string;
  }> {
    // Get explanation from grammar scientist
    const grammarAgent = this.supportAgents.get('grammarScientist');
    if (!grammarAgent) {
      throw new Error('Grammar scientist not initialized');
    }

    const explanation = await grammarAgent.chat(
      `请解释这句话的语法和文化背景: ${message}`,
      this.conversationContext
    );

    // Get response from primary agent
    const primaryResponse = await this.primaryAgent.chat(message, this.conversationContext);

    return {
      response: primaryResponse.text,
      agent: 'primary',
      metaExplanation: explanation.text,
    };
  }

  /**
   * Create primary instructor agent
   */
  private createPrimaryAgent(userLevel: string, speakingStyle: string): DeepSeekAgent {
    // Use personality agent factory
    const { createPersonalityAgent } = require('../mastra/personality-agent');
    return createPersonalityAgent({
      personality: 'friendly-coach',
      userLevel: userLevel as any,
      speakingStyle: speakingStyle as any,
    });
  }

  /**
   * Initialize all support agents
   */
  private initializeSupportAgents(userLevel: string): void {
    const { DeepSeekAgent } = require('../mastra/deepseek-agent');

    // Cultural Linguist
    this.supportAgents.set('culturalLinguist', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是文化语言学家，专门解释中文短语的历史背景和文化含义。
      用简单易懂的方式解释文化典故、成语来源和历史背景。`,
      temperature: 0.7,
    }));

    // News Analyst
    this.supportAgents.set('newsAnalyst', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是新闻分析师，专门帮助学习者理解中国新闻和时事。
      用适合${userLevel}水平的方式解释新闻内容、背景和重要性。`,
      temperature: 0.7,
    }));

    // Tone Coach
    this.supportAgents.set('toneCoach', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是声调教练，专门帮助学习者掌握中文声调。
      提供详细的声调指导、常见错误纠正和练习建议。`,
      temperature: 0.6,
    }));

    // Grammar Scientist
    this.supportAgents.set('grammarScientist', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是语法科学家，专门深入解释中文语法结构。
      用清晰的方式解释语法规则、句子结构和语言模式。`,
      temperature: 0.5,
    }));

    // Slang Consultant
    this.supportAgents.set('slangConsultant', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是俚语顾问，专门教授现代中文俚语和年轻人用语。
      解释俚语的含义、使用场景和注意事项。`,
      temperature: 0.8,
    }));

    // Business Communicator
    this.supportAgents.set('businessCommunicator', new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是商务沟通专家，专门教授专业商务中文。
      提供商务场合的恰当表达、商务礼仪和专业术语。`,
      temperature: 0.6,
    }));
  }

  /**
   * Get agent for specific need
   */
  getAgent(role: SupportAgentRole): DeepSeekAgent | undefined {
    return this.supportAgents.get(role);
  }
}

