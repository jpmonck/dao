/**
 * Quick test script to verify seeding works
 */
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function test() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Missing Supabase credentials');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Test insert
  console.log('🧪 Testing insert...');
  const testEntry = {
    simplified: '测试',
    pinyin: 'ceshi',
    pinyin_tones: 'cèshì',
    english_definitions: ['test', 'testing'],
    hsk_level: 1,
    word_type: 'verb',
    tier: 1,
  };

  const { data, error } = await supabase
    .from('chinese_lexicon')
    .upsert(testEntry, {
      onConflict: 'simplified,pinyin',
    })
    .select();

  if (error) {
    console.error('❌ Insert error:', error);
    console.error('   Code:', error.code);
    console.error('   Message:', error.message);
    console.error('   Details:', error.details);
    console.error('   Hint:', error.hint);
  } else {
    console.log('✅ Insert successful!');
    console.log('   Data:', data);
  }

  // Check current count
  const { count } = await supabase
    .from('chinese_lexicon')
    .select('*', { count: 'exact', head: true });

  console.log(`\n📊 Current table count: ${count}`);
}

test().catch(console.error);
