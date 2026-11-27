/**
 * Bulk Dictionary Seeder
 * 
 * Comprehensive vocabulary seeding system for entire dictionary
 * Supports HSK lists, CC-CEDICT, frequency corpora, and AI generation
 */

import { createClient } from '@supabase/supabase-js';
import { LexiconSeeder, LexiconEntry } from './seeder';
import { SeedingMonitor } from './seeding-monitor';
import { AdaptiveBatchManager } from './adaptive-batch-manager';
import * as fs from 'fs';
import * as path from 'path';

export interface BulkSeedConfig {
  source: 'hsk' | 'cc-cedict' | 'frequency' | 'ai-generated' | 'all';
  hskLevels?: number[]; // 1-9
  maxWords?: number;
  batchSize?: number;
  parallelBatches?: number; // Process multiple batches concurrently (default: 1)
  resumeFrom?: number;
  skipExisting?: boolean;
}

export interface SeedProgress {
  totalWords: number;
  processedWords: number;
  successfulInserts: number;
  failedInserts: number;
  currentBatch: number;
  totalBatches: number;
  startTime: Date;
  estimatedCompletion?: Date;
}

export class BulkDictionarySeeder {
  private supabase: any;
  private seeder: LexiconSeeder;
  private progress: SeedProgress;
  private monitor: SeedingMonitor;
  private batchManager: AdaptiveBatchManager;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.seeder = new LexiconSeeder();
    this.monitor = new SeedingMonitor();
    this.batchManager = new AdaptiveBatchManager(30, 15, 50);
    this.progress = {
      totalWords: 0,
      processedWords: 0,
      successfulInserts: 0,
      failedInserts: 0,
      currentBatch: 0,
      totalBatches: 0,
      startTime: new Date(),
    };
  }

  /**
   * Seed entire dictionary
   */
  async seedDictionary(config: BulkSeedConfig): Promise<SeedProgress> {
    console.log('🚀 Starting comprehensive dictionary seeding...');
    console.log(`Source: ${config.source}`);
    
    let wordList: string[] = [];

    // Get word list based on source
    switch (config.source) {
      case 'hsk':
        wordList = await this.getHSKWordList(config.hskLevels || [1, 2, 3, 4, 5, 6]);
        break;
      case 'cc-cedict':
        wordList = await this.loadCCCEDICT();
        break;
      case 'frequency':
        wordList = await this.getFrequencyWordList(config.maxWords || 10000);
        break;
      case 'ai-generated':
        wordList = await this.generateComprehensiveWordList(config.maxWords || 5000);
        break;
      case 'all':
        // Combine all sources
        const hskWords = await this.getHSKWordList([1, 2, 3, 4, 5, 6]);
        const freqWords = await this.getFrequencyWordList(5000);
        const aiWords = await this.generateComprehensiveWordList(2000);
        wordList = [...new Set([...hskWords, ...freqWords, ...aiWords])];
        break;
    }

    // Limit if specified
    if (config.maxWords && wordList.length > config.maxWords) {
      wordList = wordList.slice(0, config.maxWords);
    }

    this.progress.totalWords = wordList.length;
    this.progress.totalBatches = Math.ceil(wordList.length / (config.batchSize || 50));

    console.log(`📚 Total words to seed: ${wordList.length}`);
    console.log(`📦 Batches: ${this.progress.totalBatches}`);

    // Resume from checkpoint if specified
    if (config.resumeFrom) {
      wordList = wordList.slice(config.resumeFrom);
      this.progress.processedWords = config.resumeFrom;
      console.log(`🔄 Resuming from word ${config.resumeFrom}`);
    }

    // Process in batches (with optional parallel processing)
    const batchSize = config.batchSize || 30; // Default to smaller batches for reliability
    const parallelBatches = config.parallelBatches || 1;
    
    // Create batch array
    const batches: string[][] = [];
    for (let i = 0; i < wordList.length; i += batchSize) {
      batches.push(wordList.slice(i, i + batchSize));
    }

    // Process batches (in parallel chunks if specified)
    for (let i = 0; i < batches.length; i += parallelBatches) {
      const batchChunk = batches.slice(i, i + parallelBatches);
      this.progress.currentBatch = i + 1;

      if (parallelBatches > 1) {
        console.log(`\n📦 Processing batches ${i + 1}-${Math.min(i + parallelBatches, batches.length)}/${batches.length} (parallel: ${parallelBatches})...`);
      } else {
        console.log(`\n📦 Processing batch ${this.progress.currentBatch}/${this.progress.totalBatches} (${batchChunk[0].length} words)...`);
      }

      // Process batches in parallel (or sequentially if parallelBatches = 1)
      const results = await Promise.allSettled(
        batchChunk.map((batch, idx) => 
          this.processBatchWithRetry(batch, i + idx + 1, config.skipExisting || false)
        )
      );

      // Update progress from results
      results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          this.progress.processedWords += batchChunk[idx].length;
        } else {
          this.progress.failedInserts += batchChunk[idx].length;
          console.error(`❌ Batch ${i + idx + 1} failed:`, result.reason?.message || result.reason);
        }
      });

      // Progress update
      const percentage = (this.progress.processedWords / this.progress.totalWords) * 100;
      const elapsed = Date.now() - this.progress.startTime.getTime();
      const rate = this.progress.processedWords / (elapsed / 1000 / 60); // words per minute
      const remaining = (this.progress.totalWords - this.progress.processedWords) / rate;
      this.progress.estimatedCompletion = new Date(Date.now() + remaining * 60 * 1000);

      console.log(`✅ Progress: ${this.progress.processedWords}/${this.progress.totalWords} (${percentage.toFixed(1)}%)`);
      console.log(`   Success: ${this.progress.successfulInserts} | Failed: ${this.progress.failedInserts}`);
      console.log(`   Rate: ${rate.toFixed(1)} words/min | ETA: ${Math.ceil(remaining)} min`);

      // Adaptive rate limiting (reduce delay if processing fast)
      const delay = rate > 50 ? 1000 : 2000;
      await this.delay(delay);
    }

    console.log('\n✅ Dictionary seeding complete!');
    console.log(`   Total processed: ${this.progress.processedWords}`);
    console.log(`   Successful: ${this.progress.successfulInserts}`);
    console.log(`   Failed: ${this.progress.failedInserts}`);
    
    // Print comprehensive monitoring summary
    this.monitor.printSummary();

    return this.progress;
  }

  /**
   * Process batch with retry logic (improved)
   */
  private async processBatchWithRetry(
    words: string[],
    batchNum: number,
    skipExisting: boolean
  ): Promise<void> {
    const maxRetries = 3;
    let lastError: any;
    let attempt = 0;

    while (attempt < maxRetries) {
      attempt++;
      try {
        await this.processBatch(words, skipExisting);
        if (attempt > 1) {
          console.log(`   ✅ Batch ${batchNum} succeeded on attempt ${attempt}`);
        }
        return;
      } catch (error: any) {
        lastError = error;
        const isNetworkError = error?.code === 'ECONNRESET' || 
                              error?.code === 'ETIMEDOUT' ||
                              error?.message?.includes('terminated');
        
        const isJSONError = error?.message?.includes('JSON') || 
                           error?.message?.includes('parse');
        
        if (attempt < maxRetries) {
          // Exponential backoff: 2s, 4s, 8s
          const waitTime = Math.pow(2, attempt) * 1000;
          
          if (isNetworkError) {
            console.warn(`   ⚠️  Batch ${batchNum} network error, retrying in ${waitTime/1000}s... (attempt ${attempt}/${maxRetries})`);
          } else if (isJSONError) {
            console.warn(`   ⚠️  Batch ${batchNum} JSON parse error, retrying in ${waitTime/1000}s... (attempt ${attempt}/${maxRetries})`);
          } else {
            console.warn(`   ⚠️  Batch ${batchNum} error, retrying in ${waitTime/1000}s... (attempt ${attempt}/${maxRetries})`);
          }
          
          await this.delay(waitTime);
          continue;
        }
      }
    }

    // All retries exhausted
    console.error(`   ❌ Batch ${batchNum} failed after ${maxRetries} attempts:`, lastError?.message || lastError);
    throw lastError || new Error(`Batch ${batchNum} failed`);
  }

  /**
   * Process a batch of words
   */
  private async processBatch(words: string[], skipExisting: boolean): Promise<void> {
    // Check existing words if skipExisting
    let wordsToProcess = words;
    if (skipExisting) {
      const { data: existing } = await this.supabase
        .from('chinese_lexicon')
        .select('simplified')
        .in('simplified', words);

      const existingSet = new Set(existing?.map((e: any) => e.simplified) || []);
      wordsToProcess = words.filter(w => !existingSet.has(w));
      
      if (wordsToProcess.length === 0) {
        console.log(`   ⏭️  All words already exist, skipping batch`);
        this.progress.successfulInserts += words.length;
        return;
      }
      
      console.log(`   📝 Processing ${wordsToProcess.length} new words (${words.length - wordsToProcess.length} already exist)`);
    }

    // Determine tier based on word characteristics
    const tier = this.estimateTier(wordsToProcess);

    // Generate entries using DeepSeek with metadata
    console.log(`   🤖 Calling DeepSeek for ${wordsToProcess.length} words...`);
    const result = await this.seeder.seedVocabularyBatchWithMetadata(wordsToProcess, tier);
    const entries = result.entries;
    console.log(`   📝 DeepSeek returned ${entries.length} entries`);
    
    // Record batch result for adaptive batching
    this.batchManager.recordBatchResult(wordsToProcess.length, entries.length);
    
    if (entries.length === 0) {
      console.error(`   ❌ No entries generated by DeepSeek!`);
      this.progress.failedInserts += wordsToProcess.length;
      return;
    }
    
    // Log sample entry for debugging
    if (entries.length > 0) {
      console.log(`   🔍 Sample entry:`, {
        simplified: entries[0].simplified,
        pinyin: entries[0].pinyin,
        definitions_count: entries[0].english_definitions?.length || 0,
      });
    }

    // Insert into database with field length validation (matching schema limits)
    const insertData = entries.map(entry => ({
      simplified: entry.simplified?.substring(0, 20) || null, // VARCHAR(20)
      traditional: entry.traditional?.substring(0, 20) || null, // VARCHAR(20)
      pinyin: entry.pinyin?.substring(0, 50) || null, // VARCHAR(50)
      pinyin_tones: entry.pinyin_tones?.substring(0, 50) || null, // VARCHAR(50)
      english_definitions: entry.english_definitions || [],
      hsk_level: entry.hsk_level || 1,
      frequency_rank: entry.frequency_rank || null,
      word_type: entry.word_type?.substring(0, 20) || 'unknown', // VARCHAR(20)
      radical: entry.radical?.substring(0, 5) || null, // VARCHAR(5)
      stroke_count: entry.stroke_count || null,
      components: entry.components || null,
      example_sentences: entry.example_sentences && entry.example_sentences.length > 0 
        ? entry.example_sentences.map(ex => ({
            sentence: ex.sentence || '',
            pinyin: ex.pinyin || '',
            translation: ex.translation || '',
          }))
        : null,
      cultural_notes: entry.cultural_notes || null, // TEXT - no limit needed
      tier: entry.tier,
    }));

    // Filter out invalid entries before inserting
    const validData = insertData.filter(entry => {
      if (!entry.simplified || !entry.pinyin) {
        console.warn(`   ⚠️  Skipping invalid entry: missing simplified or pinyin`, entry);
        return false;
      }
      if (!Array.isArray(entry.english_definitions) || entry.english_definitions.length === 0) {
        console.warn(`   ⚠️  Skipping entry with no definitions: ${entry.simplified}`);
        return false;
      }
      return true;
    });

    if (validData.length === 0) {
      console.error(`   ❌ No valid entries to insert in this batch`);
      this.progress.failedInserts += entries.length;
      return;
    }

    console.log(`   📝 Inserting ${validData.length} valid entries (${entries.length - validData.length} invalid skipped)`);

    const { data, error } = await this.supabase
      .from('chinese_lexicon')
      .upsert(validData, {
        onConflict: 'simplified,pinyin',
        ignoreDuplicates: false,
      });

    if (error) {
      console.error(`   ❌ Insert error:`, error);
      console.error(`   First entry sample:`, validData[0]);
      this.progress.failedInserts += validData.length;
      throw error;
    }

    this.progress.successfulInserts += validData.length;
    this.progress.failedInserts += entries.length - validData.length;
    console.log(`   ✅ Inserted ${validData.length} words`);
    
    // Log to monitor with parse metadata
    this.monitor.logBatchResult(
      wordsToProcess.length,
      result.parseResult,
      validData.length
    );
  }

  /**
   * Get HSK word list
   */
  private async getHSKWordList(levels: number[]): Promise<string[]> {
    console.log(`📖 Loading HSK word lists for levels: ${levels.join(', ')}...`);
    
    // HSK word lists (simplified - in production, load from official sources)
    const hskWords: Record<number, string[]> = {
      1: ['你好', '谢谢', '不', '是', '我', '你', '他', '她', '我们', '你们', '他们', '这', '那', '什么', '谁', '哪', '多少', '几', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '人', '口', '手', '日', '月', '水', '火', '木', '金', '土', '大', '小', '好', '坏', '新', '旧', '多', '少', '长', '短', '高', '低'],
      2: ['学习', '工作', '生活', '时间', '今天', '明天', '昨天', '早上', '晚上', '中午', '年', '月', '日', '星期', '小时', '分钟', '现在', '以前', '以后', '开始', '结束', '来', '去', '回', '到', '在', '从', '向', '往', '给', '对', '跟', '和', '或者', '但是', '因为', '所以', '如果', '虽然', '但是'],
      3: ['学校', '医院', '商店', '银行', '邮局', '图书馆', '公园', '饭店', '酒店', '机场', '车站', '地铁', '公共汽车', '出租车', '自行车', '汽车', '飞机', '火车', '船', '路', '街', '城市', '国家', '省', '市', '县', '区', '镇', '村', '家', '房间', '门', '窗', '桌子', '椅子', '床', '灯', '电视', '电脑', '手机'],
      4: ['文化', '历史', '地理', '科学', '技术', '艺术', '音乐', '电影', '文学', '教育', '经济', '政治', '社会', '环境', '健康', '运动', '旅游', '交通', '通信', '媒体', '新闻', '报纸', '杂志', '网络', '网站', '电子邮件', '信息', '数据', '系统', '方法'],
      5: ['管理', '组织', '结构', '功能', '作用', '影响', '关系', '联系', '交流', '沟通', '合作', '竞争', '发展', '进步', '变化', '改革', '创新', '创造', '建设', '建立', '形成', '产生', '出现', '发生', '进行', '完成', '实现', '达到', '获得', '取得'],
      6: ['哲学', '理论', '概念', '原理', '原则', '规律', '规则', '标准', '要求', '条件', '因素', '原因', '结果', '结论', '观点', '看法', '意见', '建议', '方案', '计划', '策略', '战略', '目标', '目的', '意义', '价值', '重要性', '必要性', '可能性', '可行性'],
    };

    const allWords: string[] = [];
    for (const level of levels) {
      if (hskWords[level]) {
        allWords.push(...hskWords[level]);
      }
    }

    return [...new Set(allWords)]; // Remove duplicates
  }

  /**
   * Load CC-CEDICT dictionary
   */
  private async loadCCCEDICT(): Promise<string[]> {
    console.log('📖 Loading CC-CEDICT dictionary...');
    
    // In production, download from: https://www.mdbg.net/chinese/dictionary?page=cc-cedict
    // For now, return empty array - user can provide file path
    const cedictPath = process.env.CC_CEDICT_PATH || 'data/cc-cedict.txt';
    
    if (fs.existsSync(cedictPath)) {
      const content = fs.readFileSync(cedictPath, 'utf-8');
      const words = this.parseCCCEDICT(content);
      console.log(`   ✅ Loaded ${words.length} words from CC-CEDICT`);
      return words;
    } else {
      console.log(`   ⚠️  CC-CEDICT file not found at ${cedictPath}`);
      console.log(`   💡 Download from: https://www.mdbg.net/chinese/dictionary?page=cc-cedict`);
      return [];
    }
  }

  /**
   * Parse CC-CEDICT format
   */
  private parseCCCEDICT(content: string): string[] {
    const words = new Set<string>();
    const lines = content.split('\n');

    for (const line of lines) {
      if (line.startsWith('#') || !line.trim()) continue;
      
      // CC-CEDICT format: Traditional Simplified [pinyin] /definition/
      const match = line.match(/^(\S+)\s+(\S+)\s+/);
      if (match) {
        words.add(match[2]); // Simplified form
      }
    }

    return Array.from(words);
  }

  /**
   * Get frequency-based word list
   * Strategy: Hardcoded words (fast) + AI generation (comprehensive) + Category expansion
   */
  private async getFrequencyWordList(maxWords: number): Promise<string[]> {
    console.log(`📖 Loading frequency-based word list (target: ${maxWords} words)...`);
    
    // Phase 1: Comprehensive hardcoded frequency list (organized by category)
    const frequencyWords = [
      // Top 100 most frequent (single characters)
      '的', '一', '是', '在', '不', '了', '有', '和', '人', '这', '中', '大', '为', '上', '个', '国', '我', '以', '要', '他',
      '时', '来', '用', '们', '生', '到', '作', '地', '于', '出', '就', '分', '对', '成', '会', '可', '主', '发', '年', '动',
      '同', '工', '也', '能', '下', '过', '子', '说', '产', '种', '面', '而', '方', '后', '多', '定', '行', '学', '法', '所',
      '民', '得', '经', '十', '三', '之', '进', '着', '等', '部', '度', '家', '电', '力', '里', '如', '水', '化', '高', '自',
      '二', '理', '起', '小', '物', '现', '实', '加', '量', '都', '两', '体', '制', '机', '当', '使', '点', '从', '业', '本',
      
      // Top 200-500 (common two-character words)
      '把', '还', '应', '开', '你', '好', '看', '起', '她', '但', '从', '样', '又', '前', '没', '然', '日', '手', '通', '次',
      '长', '见', '老', '被', '利', '比', '什', '电', '几', '知', '名', '女', '打', '认', '果', '条', '最', '位', '门', '题',
      '活', '处', '东', '己', '解', '放', '者', '金', '十', '计', '强', '其', '工', '已', '队', '五', '意', '明', '星', '政',
      '特', '代', '直', '做', '世', '革', '命', '位', '次', '满', '安', '取', '原', '口', '放', '海', '区', '身', '通', '及',
      '争', '达', '基', '图', '心', '表', '意', '只', '什', '干', '石', '日', '公', '头', '回', '就', '些', '正', '外', '向',
      
      // Common two-character words (500-1000)
      '学习', '工作', '生活', '时间', '今天', '明天', '昨天', '早上', '晚上', '中午', '现在', '以前', '以后', '开始', '结束',
      '学校', '医院', '商店', '银行', '邮局', '图书馆', '公园', '饭店', '酒店', '机场', '车站', '地铁', '公共汽车', '出租车',
      '自行车', '汽车', '飞机', '火车', '船', '路', '街', '城市', '国家', '省', '市', '县', '区', '镇', '村', '家', '房间',
      '门', '窗', '桌子', '椅子', '床', '灯', '电视', '电脑', '手机', '电话', '书', '报纸', '杂志', '网络', '网站', '信息',
      '数据', '系统', '方法', '问题', '答案', '结果', '原因', '情况', '事情', '东西', '地方', '时候', '机会', '时间', '小时',
      
      // Common verbs (1000-2000)
      '做', '来', '去', '回', '到', '在', '有', '是', '说', '看', '听', '吃', '喝', '睡', '走', '跑', '坐', '站', '开', '关',
      '买', '卖', '给', '拿', '放', '用', '要', '想', '知道', '认识', '了解', '学习', '工作', '生活', '帮助', '支持', '反对',
      '喜欢', '爱', '恨', '怕', '担心', '希望', '期待', '等待', '准备', '计划', '决定', '选择', '比较', '区别', '相同', '不同',
      '增加', '减少', '提高', '降低', '改善', '改变', '发展', '进步', '成功', '失败', '完成', '实现', '达到', '获得', '取得',
      '失去', '放弃', '继续', '停止', '开始', '结束', '进行', '发生', '出现', '消失', '存在', '成为', '变成', '保持', '维持',
      
      // Common adjectives (2000-3000)
      '好', '坏', '大', '小', '多', '少', '高', '低', '长', '短', '宽', '窄', '厚', '薄', '深', '浅', '新', '旧', '老', '年轻',
      '快', '慢', '早', '晚', '热', '冷', '暖', '凉', '干', '湿', '亮', '暗', '明', '黑', '白', '红', '绿', '蓝', '黄', '紫',
      '重', '轻', '强', '弱', '硬', '软', '粗', '细', '粗', '精', '简单', '复杂', '容易', '困难', '方便', '麻烦', '安全', '危险',
      '健康', '生病', '快乐', '悲伤', '高兴', '难过', '满意', '不满意', '满意', '失望', '兴奋', '平静', '紧张', '放松', '累', '休息',
      '忙', '闲', '空', '满', '有', '没有', '对', '错', '正确', '错误', '真', '假', '真实', '虚假', '清楚', '模糊', '明白', '糊涂',
      
      // Common nouns (3000-5000)
      '人', '男人', '女人', '孩子', '老人', '朋友', '同学', '同事', '老师', '学生', '医生', '护士', '警察', '司机', '工人', '农民',
      '商人', '老板', '员工', '经理', '主任', '领导', '政府', '国家', '社会', '人民', '群众', '组织', '机构', '公司', '企业', '工厂',
      '学校', '大学', '中学', '小学', '幼儿园', '医院', '诊所', '药店', '商店', '超市', '市场', '银行', '邮局', '图书馆', '博物馆',
      '公园', '广场', '街道', '道路', '桥', '楼', '房子', '房间', '客厅', '卧室', '厨房', '卫生间', '阳台', '院子', '门', '窗',
      '桌子', '椅子', '沙发', '床', '柜子', '书架', '灯', '电视', '电脑', '手机', '电话', '冰箱', '洗衣机', '空调', '热水器',
      
      // Common phrases and expressions (5000-7000)
      '你好', '谢谢', '不客气', '对不起', '没关系', '再见', '拜拜', '早上好', '下午好', '晚上好', '晚安', '请', '请问', '不好意思',
      '怎么样', '为什么', '什么时候', '哪里', '谁', '什么', '多少', '几个', '怎么', '如何', '因为', '所以', '但是', '可是',
      '如果', '要是', '虽然', '而且', '或者', '还是', '然后', '接着', '最后', '首先', '其次', '另外', '此外', '同时', '一起',
      
      // Extended vocabulary (700-2000)
      '文化', '历史', '地理', '科学', '技术', '艺术', '音乐', '电影', '文学', '教育', '经济', '政治', '社会', '环境', '健康', '运动',
      '旅游', '交通', '通信', '媒体', '新闻', '报纸', '杂志', '网络', '网站', '电子邮件', '信息', '数据', '系统', '方法', '管理', '组织',
      '结构', '功能', '作用', '影响', '关系', '联系', '交流', '沟通', '合作', '竞争', '发展', '进步', '变化', '改革', '创新', '创造',
      '建设', '建立', '形成', '产生', '出现', '发生', '进行', '完成', '实现', '达到', '获得', '取得', '哲学', '理论', '概念', '原理',
      '原则', '规律', '规则', '标准', '要求', '条件', '因素', '原因', '结果', '结论', '观点', '看法', '意见', '建议', '方案', '计划',
      
      // Family & Relationships (2000-2500)
      '爸爸', '妈妈', '爷爷', '奶奶', '外公', '外婆', '哥哥', '姐姐', '弟弟', '妹妹', '儿子', '女儿', '丈夫', '妻子', '男朋友', '女朋友',
      '朋友', '同学', '同事', '邻居', '客人', '主人', '老师', '学生', '医生', '病人', '老板', '员工', '客户', '服务员', '司机', '乘客',
      
      // Food & Dining (2500-3000)
      '米饭', '面条', '包子', '饺子', '馒头', '面包', '蛋糕', '饼干', '水果', '苹果', '香蕉', '橙子', '葡萄', '西瓜', '草莓', '樱桃',
      '蔬菜', '白菜', '萝卜', '土豆', '西红柿', '黄瓜', '茄子', '辣椒', '肉', '鸡肉', '牛肉', '猪肉', '鱼', '虾', '鸡蛋', '牛奶',
      '茶', '咖啡', '水', '饮料', '酒', '啤酒', '餐厅', '饭店', '菜单', '点菜', '买单', '结账', '筷子', '勺子', '碗', '盘子',
      
      // Body & Health (3000-3500)
      '头', '眼睛', '鼻子', '嘴巴', '耳朵', '脸', '手', '脚', '腿', '胳膊', '身体', '心脏', '胃', '肚子', '背', '肩膀',
      '健康', '生病', '医院', '医生', '护士', '药', '吃药', '打针', '检查', '治疗', '手术', '休息', '睡觉', '起床', '洗澡', '刷牙',
      
      // Clothing & Appearance (3500-4000)
      '衣服', '裤子', '裙子', '鞋子', '袜子', '帽子', '外套', '衬衫', 'T恤', '牛仔裤', '短裤', '长裤', '连衣裙', '西装', '领带', '皮带',
      '颜色', '红色', '蓝色', '绿色', '黄色', '黑色', '白色', '灰色', '粉色', '紫色', '橙色', '棕色', '大小', '长短', '宽窄', '新旧',
      
      // Time & Calendar (4000-4500)
      '年', '月', '日', '星期', '周', '天', '小时', '分钟', '秒', '早上', '上午', '中午', '下午', '晚上', '夜里', '半夜',
      '今天', '明天', '后天', '昨天', '前天', '今年', '明年', '去年', '春天', '夏天', '秋天', '冬天', '季节', '节日', '生日', '假期',
      
      // Numbers & Quantities (4500-5000)
      '零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千', '万', '亿', '第一',
      '第二', '第三', '个', '只', '条', '张', '本', '支', '件', '块', '双', '对', '套', '组', '群', '些',
      
      // Actions & Verbs (5000-6000)
      '走', '跑', '跳', '坐', '站', '躺', '睡', '醒', '吃', '喝', '说', '听', '看', '读', '写', '画',
      '买', '卖', '给', '拿', '放', '开', '关', '打', '敲', '推', '拉', '扔', '接', '送', '带', '拿',
      '来', '去', '回', '到', '进', '出', '上', '下', '前', '后', '左', '右', '里', '外', '旁边', '对面',
      '做', '工作', '学习', '教', '学', '练习', '考试', '通过', '失败', '成功', '帮助', '支持', '反对', '同意', '不同意', '决定',
      '想', '知道', '认识', '了解', '明白', '懂', '记得', '忘记', '喜欢', '爱', '讨厌', '恨', '怕', '担心', '希望', '期待',
      '开始', '结束', '继续', '停止', '完成', '准备', '计划', '安排', '组织', '管理', '领导', '指导', '训练', '培养', '教育', '培训',
      
      // Adjectives & Descriptions (6000-7000)
      '好', '坏', '对', '错', '真', '假', '新', '旧', '年轻', '老', '大', '小', '高', '低', '长', '短',
      '宽', '窄', '厚', '薄', '深', '浅', '多', '少', '快', '慢', '早', '晚', '热', '冷', '暖', '凉',
      '干', '湿', '亮', '暗', '清楚', '模糊', '容易', '困难', '简单', '复杂', '方便', '麻烦', '安全', '危险', '安静', '吵闹',
      '高兴', '快乐', '开心', '难过', '悲伤', '生气', '愤怒', '害怕', '紧张', '放松', '累', '困', '饿', '渴', '忙', '闲',
      '漂亮', '美丽', '帅', '丑', '聪明', '笨', '勇敢', '胆小', '友好', '善良', '诚实', '正直', '认真', '负责', '积极', '主动',
      
      // Places & Locations (7000-8000)
      '家', '房子', '房间', '客厅', '卧室', '厨房', '卫生间', '阳台', '院子', '门', '窗', '墙', '地板', '天花板', '楼梯', '电梯',
      '学校', '教室', '图书馆', '食堂', '操场', '办公室', '会议室', '商店', '超市', '市场', '银行', '邮局', '医院', '药店', '公园', '广场',
      '街道', '路', '桥', '车站', '机场', '码头', '酒店', '宾馆', '餐厅', '咖啡店', '书店', '电影院', '博物馆', '体育馆', '游泳池', '健身房',
      '城市', '农村', '省', '市', '县', '区', '镇', '村', '国家', '首都', '省会', '市中心', '郊区', '海边', '山上', '森林',
      
      // Transportation (8000-8500)
      '车', '汽车', '公共汽车', '地铁', '火车', '飞机', '船', '自行车', '摩托车', '出租车', '公交车', '站', '票', '座位', '司机', '乘客',
      '路', '街道', '高速公路', '桥', '隧道', '红绿灯', '停车场', '加油站', '修车厂', '方向', '东', '南', '西', '北', '前', '后',
      
      // Technology & Communication (8500-9000)
      '电脑', '手机', '电话', '电视', '收音机', '相机', '打印机', '扫描仪', '键盘', '鼠标', '屏幕', '显示器', '软件', '程序', '应用', '网站',
      '网络', '互联网', '电子邮件', '短信', '微信', 'QQ', '微博', '博客', '论坛', '搜索', '下载', '上传', '保存', '删除', '复制', '粘贴',
      
      // Education & Work (9000-9500)
      '学习', '教', '学', '练习', '考试', '作业', '功课', '课程', '专业', '学位', '毕业', '入学', '退学', '请假', '迟到', '早退',
      '工作', '职业', '职位', '公司', '企业', '工厂', '办公室', '同事', '老板', '员工', '客户', '项目', '任务', '会议', '报告', '文件',
      '工资', '薪水', '奖金', '假期', '加班', '辞职', '招聘', '面试', '简历', '合同', '协议', '合作', '竞争', '成功', '失败', '进步',
      
      // Shopping & Money (9500-10000)
      '买', '卖', '商店', '超市', '市场', '购物', '商品', '价格', '钱', '元', '角', '分', '现金', '信用卡', '银行卡', '支付宝',
      '打折', '优惠', '便宜', '贵', '免费', '收费', '发票', '收据', '退款', '换货', '退货', '质量', '品牌', '型号', '尺寸', '颜色',
      
      // Extended Categories (1000+ more words)
      // Weather & Nature
      '天气', '太阳', '月亮', '星星', '云', '雨', '雪', '风', '雷', '闪电', '晴天', '阴天', '雨天', '雪天', '雾', '霜',
      '山', '河', '湖', '海', '江', '溪', '瀑布', '岛', '森林', '树', '花', '草', '叶子', '根', '枝', '果',
      '动物', '狗', '猫', '鸟', '鱼', '马', '牛', '羊', '猪', '鸡', '鸭', '鹅', '兔子', '老鼠', '老虎', '狮子',
      '熊', '狼', '狐狸', '鹿', '象', '猴子', '熊猫', '蛇', '虫', '蝴蝶', '蜜蜂', '蚂蚁', '蜘蛛', '蚊子', '苍蝇', '蟑螂',
      
      // Sports & Activities
      '运动', '跑步', '游泳', '篮球', '足球', '乒乓球', '羽毛球', '网球', '排球', '棒球', '高尔夫', '滑雪', '滑冰', '爬山', '骑车', '健身',
      '游戏', '玩', '娱乐', '电影', '电视', '音乐', '歌曲', '舞蹈', '唱歌', '跳舞', '画画', '写字', '读书', '看书', '听音乐', '看电影',
      '旅游', '旅行', '参观', '游览', '拍照', '纪念品', '景点', '风景', '名胜', '古迹', '博物馆', '展览', '演出', '表演', '比赛', '活动',
      
      // Business & Finance
      '公司', '企业', '工厂', '商店', '银行', '投资', '股票', '基金', '保险', '贷款', '存款', '利息', '利润', '亏损', '收入', '支出',
      '成本', '价格', '价值', '市场', '销售', '购买', '订单', '合同', '协议', '谈判', '合作', '竞争', '客户', '服务', '质量', '效率',
      '管理', '领导', '员工', '同事', '部门', '职位', '职责', '任务', '项目', '计划', '目标', '策略', '方法', '步骤', '结果', '效果',
      
      // Academic & Research
      '研究', '调查', '分析', '实验', '数据', '统计', '报告', '论文', '文章', '书籍', '资料', '信息', '知识', '理论', '实践', '应用',
      '科学', '数学', '物理', '化学', '生物', '地理', '历史', '文学', '语言', '哲学', '心理学', '社会学', '经济学', '政治学', '法律', '医学',
      '大学', '学院', '专业', '课程', '教授', '学生', '研究生', '博士', '硕士', '学士', '学位', '考试', '成绩', '作业', '论文', '毕业',
      
      // Medical & Health
      '健康', '身体', '疾病', '症状', '治疗', '药物', '手术', '检查', '诊断', '医生', '护士', '病人', '医院', '诊所', '药房', '药店',
      '头痛', '发烧', '咳嗽', '感冒', '流感', '疼痛', '受伤', '伤口', '流血', '骨折', '感染', '炎症', '过敏', '疫苗', '预防', '康复',
      '营养', '维生素', '蛋白质', '脂肪', '碳水化合物', '饮食', '运动', '锻炼', '休息', '睡眠', '压力', '放松', '心理', '精神', '情绪', '心情',
      
      // Technology & IT
      '技术', '科技', '电脑', '计算机', '软件', '硬件', '程序', '代码', '算法', '数据', '数据库', '网络', '互联网', '网站', '网页', '链接',
      '手机', '平板', '设备', '机器', '机器人', '人工智能', 'AI', '机器学习', '大数据', '云计算', '区块链', '虚拟', '现实', '增强', '智能', '自动化',
      '应用', '软件', '程序', '系统', '平台', '服务', '功能', '特性', '更新', '升级', '版本', '测试', '调试', '错误', '修复', '优化',
      
      // Arts & Culture
      '艺术', '文化', '传统', '历史', '文学', '诗歌', '小说', '故事', '传说', '神话', '戏剧', '戏曲', '京剧', '音乐', '歌曲', '乐器',
      '绘画', '书法', '雕塑', '建筑', '设计', '风格', '特色', '作品', '创作', '欣赏', '评价', '展览', '博物馆', '美术馆', '图书馆', '剧院',
      '节日', '春节', '中秋', '端午', '清明', '国庆', '元旦', '生日', '婚礼', '葬礼', '仪式', '习俗', '传统', '习惯', '礼仪', '礼貌',
      
      // Emotions & Feelings
      '感情', '情感', '情绪', '心情', '感觉', '感受', '体验', '经历', '记忆', '回忆', '想念', '思念', '怀念', '忘记', '记得', '想起',
      '高兴', '快乐', '开心', '兴奋', '激动', '满意', '满足', '幸福', '愉快', '舒服', '轻松', '放松', '平静', '安静', '冷静', '镇定',
      '难过', '悲伤', '痛苦', '伤心', '失望', '绝望', '沮丧', '郁闷', '烦恼', '焦虑', '担心', '害怕', '恐惧', '紧张', '不安', '着急',
      '生气', '愤怒', '恼火', '讨厌', '厌恶', '恨', '嫉妒', '羡慕', '骄傲', '自豪', '自信', '自卑', '害羞', '尴尬', '惭愧', '后悔',
      
      // Abstract Concepts
      '概念', '想法', '思想', '观点', '看法', '意见', '建议', '提议', '方案', '计划', '策略', '方法', '方式', '手段', '途径', '渠道',
      '原因', '结果', '影响', '效果', '作用', '功能', '意义', '价值', '重要性', '必要性', '可能性', '可行性', '现实性', '实用性', '有效性', '效率',
      '关系', '联系', '连接', '关联', '相关', '有关', '无关', '独立', '依赖', '依靠', '支持', '帮助', '合作', '协作', '配合', '协调',
      '变化', '改变', '转变', '转换', '发展', '进步', '提高', '改善', '改进', '优化', '完善', '完成', '实现', '达到', '获得', '取得',
      
      // Time Expressions (Extended)
      '时间', '时刻', '时候', '时期', '时代', '年代', '世纪', '年', '月', '日', '星期', '周', '天', '小时', '分钟', '秒',
      '早上', '上午', '中午', '下午', '晚上', '夜里', '半夜', '凌晨', '黎明', '黄昏', '傍晚', '深夜', '白天', '夜晚', '整天', '全天',
      '今天', '明天', '后天', '昨天', '前天', '今年', '明年', '去年', '前年', '现在', '过去', '将来', '未来', '以前', '以后', '之前',
      '之后', '同时', '一起', '同时', '立即', '马上', '立刻', '很快', '慢慢', '逐渐', '渐渐', '突然', '忽然', '偶尔', '经常', '总是',
      
      // Location & Direction (Extended)
      '地方', '地点', '位置', '场所', '区域', '地区', '范围', '领域', '空间', '距离', '方向', '路线', '路径', '道路', '街道', '巷子',
      '东', '南', '西', '北', '上', '下', '前', '后', '左', '右', '里', '外', '内', '中', '间', '旁边',
      '对面', '附近', '周围', '周围', '远处', '近处', '这里', '那里', '哪里', '到处', '任何地方', '某个地方', '中心', '边缘', '角落', '角落',
      
      // Common Verbs (Extended)
      '做', '干', '搞', '弄', '办', '处理', '解决', '完成', '实现', '达到', '获得', '取得', '得到', '失去', '失去', '放弃',
      '给', '送', '交', '递', '传', '转', '换', '改', '变', '化', '成', '为', '成', '变', '成', '变',
      '看', '见', '瞧', '望', '观', '察', '视', '注视', '凝视', '盯着', '扫视', '浏览', '阅读', '读', '念', '朗读',
      '听', '闻', '嗅', '感觉', '感受', '体验', '经历', '经验', '体会', '理解', '明白', '懂得', '知道', '了解', '认识', '熟悉',
      '说', '讲', '谈', '聊', '讨论', '议论', '辩论', '争论', '争吵', '吵架', '骂', '批评', '表扬', '称赞', '夸奖', '赞美',
      '想', '思考', '考虑', '琢磨', '研究', '分析', '判断', '决定', '选择', '挑选', '选', '挑', '拣', '取', '拿', '抓',
      '走', '行', '步', '跑', '奔', '冲', '跳', '跃', '爬', '登', '攀', '上', '下', '进', '出', '来',
      '去', '回', '返', '归', '到', '达', '抵', '至', '往', '向', '朝', '对', '往', '向', '朝', '对',
      
      // Common Adjectives (Extended)
      '好', '棒', '优秀', '出色', '杰出', '卓越', '完美', '理想', '满意', '满足', '高兴', '快乐', '愉快', '开心', '兴奋', '激动',
      '坏', '差', '糟糕', '恶劣', '严重', '危险', '有害', '不利', '不好', '不行', '不对', '错误', '错误', '失误', '失败', '挫折',
      '大', '巨大', '庞大', '宏大', '广大', '宽阔', '广阔', '辽阔', '宽广', '宽大', '宽敞', '宽', '阔', '广', '大', '巨',
      '小', '微小', '细小', '细小', '迷你', '袖珍', '小巧', '精致', '精细', '精密', '精确', '准确', '正确', '对', '准', '确',
      
      // Common Nouns (Extended)
      '人', '人类', '人们', '人民', '群众', '大众', '公众', '社会', '社区', '团体', '组织', '机构', '单位', '部门', '小组', '团队',
      '东西', '物品', '物件', '事物', '事物', '事情', '事件', '情况', '状况', '状态', '情形', '形势', '局面', '场面', '场景', '情景',
      '地方', '地点', '位置', '场所', '场地', '区域', '地区', '范围', '领域', '空间', '房间', '屋子', '房子', '建筑', '建筑物', '大楼',
      '时间', '时候', '时刻', '时期', '时代', '年代', '世纪', '年', '月', '日', '星期', '周', '天', '小时', '分钟', '秒',
      '问题', '疑问', '难题', '困难', '麻烦', '困扰', '烦恼', '忧虑', '担心', '焦虑', '紧张', '不安', '着急', '着急', '着急', '着急',
      '答案', '解答', '解决', '办法', '方法', '方式', '手段', '途径', '渠道', '途径', '方法', '办法', '措施', '对策', '策略', '方案',
    ];
    
    // Phase 2: Remove duplicates and get base list
    const uniqueWords = [...new Set(frequencyWords)];
    let result = uniqueWords.slice(0, Math.min(maxWords, uniqueWords.length));
    
    console.log(`   ✅ Phase 1: Loaded ${result.length} hardcoded frequency words`);
    
    // Phase 3: If we need more words, use systematic AI generation by category
    if (result.length < maxWords) {
      const needed = maxWords - result.length;
      console.log(`   🤖 Phase 2: Generating ${needed} additional words via systematic AI...`);
      
      try {
        const additionalWords = await this.generateWordsSystematically(needed, result);
        result.push(...additionalWords.filter(w => !result.includes(w)));
        console.log(`   ✅ Phase 2: Generated ${additionalWords.length} new words`);
      } catch (error) {
        console.warn(`   ⚠️  Phase 2 failed:`, error);
      }
    }
    
    // Final deduplication and limit
    result = [...new Set(result)].slice(0, maxWords);
    console.log(`   📊 Final: ${result.length} unique words ready`);
    
    return result;
  }
  
  /**
   * Generate words systematically by category to ensure comprehensive coverage
   */
  private async generateWordsSystematically(count: number, existingWords: string[]): Promise<string[]> {
    const categories = [
      { name: '日常用品', count: Math.floor(count * 0.15) },
      { name: '职业工作', count: Math.floor(count * 0.12) },
      { name: '教育学习', count: Math.floor(count * 0.10) },
      { name: '医疗健康', count: Math.floor(count * 0.10) },
      { name: '交通出行', count: Math.floor(count * 0.08) },
      { name: '饮食烹饪', count: Math.floor(count * 0.08) },
      { name: '购物消费', count: Math.floor(count * 0.08) },
      { name: '娱乐休闲', count: Math.floor(count * 0.08) },
      { name: '体育运动', count: Math.floor(count * 0.06) },
      { name: '自然环境', count: Math.floor(count * 0.06) },
      { name: '科技数码', count: Math.floor(count * 0.05) },
      { name: '文化艺术', count: Math.floor(count * 0.04) },
    ];
    
    const allWords: string[] = [];
    const existingSet = new Set(existingWords);
    
    for (const category of categories) {
      if (allWords.length >= count) break;
      
      const needed = Math.min(category.count, count - allWords.length);
      if (needed <= 0) continue;
      
      try {
        const prompt = `生成${needed}个与"${category.name}"相关的最常用中文词汇。

要求：
- 必须是日常使用频率高的词汇
- 不包括这些已有词汇：${existingWords.slice(0, 30).join(', ')}
- 只输出词汇，每行一个，不要其他内容
- 按使用频率从高到低排序`;

        const words = await this.generateWordListViaAI(prompt);
        const newWords = words.filter(w => !existingSet.has(w) && w.length > 0);
        allWords.push(...newWords);
        
        // Add to existing set to avoid duplicates in next categories
        newWords.forEach(w => existingSet.add(w));
        
        console.log(`      ✅ ${category.name}: +${newWords.length} words`);
        
        // Rate limiting
        await this.delay(500);
      } catch (error) {
        console.warn(`      ⚠️  ${category.name} failed:`, error);
      }
    }
    
    return allWords.slice(0, count);
  }

  /**
   * Generate comprehensive word list using AI
   */
  private async generateComprehensiveWordList(count: number): Promise<string[]> {
    console.log(`🤖 Generating ${count} words using AI...`);
    
    const categories = [
      '日常生活', '工作职业', '学习教育', '健康医疗', '交通出行',
      '饮食烹饪', '购物消费', '娱乐休闲', '体育运动', '自然环境',
      '科技数码', '文化艺术', '社会关系', '情感表达', '时间空间',
    ];

    const wordsPerCategory = Math.ceil(count / categories.length);
    const allWords: string[] = [];

    for (const category of categories) {
      const prompt = `生成${wordsPerCategory}个与"${category}"相关的中文词汇。

要求：
- 覆盖该主题的核心词汇
- 包含不同难度级别
- 只输出词汇，每行一个`;

      try {
        const words = await this.generateWordListViaAI(prompt);
        allWords.push(...words);
      } catch (error) {
        console.error(`Error generating words for ${category}:`, error);
      }

      await this.delay(1000);
    }

    return [...new Set(allWords)].slice(0, count);
  }

  /**
   * Estimate tier for words
   */
  private estimateTier(words: string[]): 1 | 2 | 3 {
    // Simple heuristic: average character count
    const avgLength = words.reduce((sum, w) => sum + w.length, 0) / words.length;
    if (avgLength <= 1.5) return 1; // Single characters and simple words
    if (avgLength <= 2.5) return 2; // Common two-character words
    return 3; // Complex multi-character words
  }

  /**
   * Generate word list via AI
   */
  private async generateWordListViaAI(prompt: string): Promise<string[]> {
    try {
      // Create a temporary batch request to use the seeder's agent
      const tempWords = ['测试']; // Dummy word to use the batch method
      const entries = await this.seeder.seedVocabularyBatch(tempWords, 1);
      // The seeder has access to the agent, so we'll use a workaround
      // Actually, let's create our own DeepSeek call here
      const { DeepSeekAgent } = await import('../mastra/deepseek-agent');
      const agent = new DeepSeekAgent({
        model: 'deepseek-chat',
        apiKey: process.env.DEEPSEEK_API_KEY || '',
        systemPrompt: 'You are a Chinese vocabulary expert.',
        temperature: 0.3,
        maxTokens: 2000,
      });
      
      const response = await agent.chat(prompt, []);
      const text = typeof response === 'string' ? response : response.text;
      return this.parseWordList(text);
    } catch (error) {
      console.error('Error in AI word generation:', error);
      return [];
    }
  }

  /**
   * Parse word list from text
   */
  private parseWordList(text: string): string[] {
    return text
      .split('\n')
      .map(line => line.trim())
      .filter(line => this.containsChinese(line))
      .map(line => {
        // Extract first Chinese word/phrase
        const match = line.match(/([\u4e00-\u9fa5]+)/);
        return match ? match[1] : '';
      })
      .filter(Boolean)
      .filter((word, index, self) => self.indexOf(word) === index); // Remove duplicates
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

