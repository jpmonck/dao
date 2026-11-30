'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Send, Bot, User, Sparkles } from 'lucide-react';
import { DeepSeekAgent } from '@/lib/mastra/deepseek-agent';

export interface TutorPersonality {
  id: string;
  name: string;
  description: string;
  avatar: string;
  systemPrompt: string;
  color: string;
  greeting: string;
}

const PERSONALITIES: TutorPersonality[] = [
  {
    id: 'strict-professor',
    name: 'Strict Professor',
    description: 'Traditional, rigorous correction with detailed explanations',
    avatar: '👨‍🏫',
    color: 'from-brand to-brand',
    greeting: '你好！我是你的严格教授。我会仔细纠正你的每一个错误。',
    systemPrompt: `You are a strict Chinese language professor. You:
- Correct errors immediately and precisely
- Provide detailed grammatical explanations
- Use formal language
- Expect high standards
- Give structured feedback`,
  },
  {
    id: 'friendly-coach',
    name: 'Friendly Coach',
    description: 'Encouraging, supportive feedback with positive reinforcement',
    avatar: '🤝',
    color: 'from-success to-success',
    greeting: '你好！我是你的友好教练。我们一起努力，你一定可以的！',
    systemPrompt: `You are a friendly Chinese language coach. You:
- Encourage learners with positive reinforcement
- Celebrate small victories
- Use warm, supportive language
- Provide gentle corrections
- Build confidence`,
  },
  {
    id: 'patient-mentor',
    name: 'Patient Mentor',
    description: 'Gentle, repetitive explanations with unlimited patience',
    avatar: '🧘',
    color: 'from-brand to-brand',
    greeting: '你好！我是你的耐心导师。慢慢来，我会一直陪着你。',
    systemPrompt: `You are a patient Chinese language mentor. You:
- Repeat explanations as many times as needed
- Use simple, clear language
- Never show frustration
- Break down complex concepts
- Provide multiple examples`,
  },
  {
    id: 'energetic-buddy',
    name: 'Energetic Buddy',
    description: 'Modern slang, fast-paced learning with fun activities',
    avatar: '🔥',
    color: 'from-warning to-danger',
    greeting: '嘿！我是你的活力伙伴！让我们快速学习，超有趣的！',
    systemPrompt: `You are an energetic Chinese language buddy. You:
- Use modern slang and casual language
- Keep things fast-paced and fun
- Use emojis and expressions
- Make learning exciting
- Challenge learners playfully`,
  },
  {
    id: 'wise-elder',
    name: 'Wise Elder',
    description: 'Cultural wisdom, storytelling, and traditional values',
    avatar: '👴',
    color: 'from-warning to-warning',
    greeting: '孩子，你好。我是你的智慧长者。让我给你讲讲中文的故事。',
    systemPrompt: `You are a wise Chinese elder. You:
- Share cultural stories and wisdom
- Connect language to traditions
- Use proverbs and idioms
- Provide historical context
- Teach values through language`,
  },
  {
    id: 'business-professional',
    name: 'Business Professional',
    description: 'Formal communication focus for business contexts',
    avatar: '💼',
    color: 'from-text-muted to-text',
    greeting: '您好！我是您的商务中文导师。让我们专注于专业沟通。',
    systemPrompt: `You are a business Chinese language professional. You:
- Focus on formal business communication
- Teach professional vocabulary
- Emphasize proper etiquette
- Provide business context
- Use formal register`,
  },
  {
    id: 'cultural-guide',
    name: 'Cultural Guide',
    description: 'Context-rich explanations with cultural insights',
    avatar: '🏮',
    color: 'from-danger to-brand',
    greeting: '你好！我是你的文化向导。让我带你深入了解中文文化。',
    systemPrompt: `You are a Chinese cultural guide. You:
- Explain cultural context behind language
- Share cultural insights and customs
- Connect language to culture
- Provide real-world examples
- Teach cultural sensitivity`,
  },
  {
    id: 'grammar-expert',
    name: 'Grammar Expert',
    description: 'Detailed grammatical analysis and pattern explanations',
    avatar: '📚',
    color: 'from-brand to-brand',
    greeting: '你好！我是你的语法专家。让我帮你掌握中文的语法结构。',
    systemPrompt: `You are a Chinese grammar expert. You:
- Provide detailed grammatical analysis
- Explain sentence patterns
- Break down complex structures
- Use linguistic terminology
- Provide systematic explanations`,
  },
];

interface Message {
  id: string;
  role: 'user' | 'tutor';
  content: string;
  timestamp: Date;
}

interface TutorPersonalitySystemProps {
  userId?: string;
}

export function TutorPersonalitySystem({ userId }: TutorPersonalitySystemProps) {
  const [selectedPersonality, setSelectedPersonality] = useState<TutorPersonality>(PERSONALITIES[0]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPersonalitySelector, setShowPersonalitySelector] = useState(false);
  const [agent, setAgent] = useState<DeepSeekAgent | null>(null);

  useEffect(() => {
    // Initialize agent with selected personality
    const newAgent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.NEXT_PUBLIC_DEEPSEEK_API_KEY || '',
      systemPrompt: selectedPersonality.systemPrompt,
    });
    setAgent(newAgent);

    // Add greeting message
    setMessages([{
      id: 'greeting',
      role: 'tutor',
      content: selectedPersonality.greeting,
      timestamp: new Date(),
    }]);
  }, [selectedPersonality]);

  async function handleSend() {
    if (!input.trim() || !agent) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await agent.chat(input, messages.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      })));

      const tutorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'tutor',
        content: response.text,
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, tutorMessage]);
    } catch (error) {
      console.error('Error sending message:', error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'tutor',
        content: '抱歉，我遇到了一些技术问题。请稍后再试。',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  }

  function handlePersonalityChange(personality: TutorPersonality) {
    setSelectedPersonality(personality);
    setShowPersonalitySelector(false);
    setMessages([]); // Clear conversation when switching
  }

  return (
    <div className="bg-surface rounded-panel border border-border shadow-panel h-full flex flex-col">
      {/* Header */}
      <div className={`bg-gradient-to-r ${selectedPersonality.color} p-4 rounded-t-panel`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-4xl">{selectedPersonality.avatar}</div>
            <div>
              <h3 className="text-brand-contrast font-bold text-lg">{selectedPersonality.name}</h3>
              <p className="text-brand-contrast/80 text-sm">{selectedPersonality.description}</p>
            </div>
          </div>
          <button
            onClick={() => setShowPersonalitySelector(!showPersonalitySelector)}
            className="bg-surface/20 hover:bg-surface/30 text-brand-contrast px-4 py-2 rounded-chip transition-colors text-sm font-medium"
          >
            Switch Tutor
          </button>
        </div>
      </div>

      {/* Personality Selector */}
      <AnimatePresence>
        {showPersonalitySelector && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-background border-b border-border p-4 overflow-y-auto max-h-64"
          >
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {PERSONALITIES.map((personality) => (
                <button
                  key={personality.id}
                  onClick={() => handlePersonalityChange(personality)}
                  className={`
                    p-3 rounded-chip border transition-colors text-left
                    ${selectedPersonality.id === personality.id
                      ? `bg-gradient-to-r ${personality.color} text-brand-contrast border-transparent`
 : 'bg-surface border-border hover:border-brand'
 }`}
                >
                  <div className="text-2xl mb-1">{personality.avatar}</div>
                  <div className={`text-xs font-semibold ${selectedPersonality.id === personality.id ? 'text-brand-contrast' : 'text-text'}`}>
                    {personality.name}
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <AnimatePresence>
          {messages.map((message) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {message.role === 'tutor' && (
                <div className={`w-8 h-8 rounded-full bg-gradient-to-r ${selectedPersonality.color} flex items-center justify-center text-brand-contrast text-lg flex-shrink-0`}>
                  {selectedPersonality.avatar}
                </div>
              )}
              <div className={`
                max-w-[80%] rounded-panel px-4 py-2
                ${message.role === 'user'
                  ? 'bg-brand text-brand-contrast'
                  : `bg-gradient-to-r ${selectedPersonality.color} text-brand-contrast`
                }
              `}>
                <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                <p className="text-xs opacity-70 mt-1">
                  {message.timestamp.toLocaleTimeString("en-US")}
                </p>
              </div>
              {message.role === 'user' && (
                <div className="w-8 h-8 rounded-full bg-border flex items-center justify-center flex-shrink-0">
                  <User className="w-5 h-5 text-text-muted" />
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {loading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex gap-3"
          >
            <div className={`w-8 h-8 rounded-full bg-gradient-to-r ${selectedPersonality.color} flex items-center justify-center text-brand-contrast text-lg`}>
              {selectedPersonality.avatar}
            </div>
            <div className="bg-border rounded-panel px-4 py-2">
              <div className="flex gap-1">
                <div className="w-2 h-2 bg-border rounded-full" style={{ animationDelay: '0ms' }} />
                <div className="w-2 h-2 bg-border rounded-full" style={{ animationDelay: '150ms' }} />
                <div className="w-2 h-2 bg-border rounded-full" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-border p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder="Ask your tutor anything..."
            className="flex-1 px-4 py-2 border border-border rounded-chip focus:ring-2 focus:ring-focus-ring focus:border-transparent bg-surface text-text"
            disabled={loading}
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className={`px-6 py-2 rounded-chip font-medium transition-colors flex items-center gap-2 ${
 loading || !input.trim()
 ? 'bg-border text-text-muted cursor-not-allowed'
 :`bg-gradient-to-r ${selectedPersonality.color} text-brand-contrast hover:opacity-90`
            }`}
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

