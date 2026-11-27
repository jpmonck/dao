/**
 * Comprehensive Dictionary Seeding Script
 * 
 * Seeds entire Chinese dictionary from multiple sources
 */

import { BulkDictionarySeeder } from '../lib/lexicon/bulk-seeder';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Use service role key for seeding (bypasses RLS)
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Supabase credentials not found in .env.local');
    console.error('   Please set NEXT_PUBLIC_SUPABASE_URL');
    console.error('   For seeding, SUPABASE_SERVICE_ROLE_KEY is recommended (bypasses RLS)');
    console.error('   Otherwise, NEXT_PUBLIC_SUPABASE_ANON_KEY will be used');
    process.exit(1);
  }
  
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('⚠️  Using ANON key - RLS policies may block inserts');
    console.warn('   For best results, set SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }

  if (!process.env.DEEPSEEK_API_KEY) {
    console.error('❌ DEEPSEEK_API_KEY not found in .env.local');
    process.exit(1);
  }

  const seeder = new BulkDictionarySeeder(supabaseUrl, supabaseKey);

  if (command === 'hsk') {
    const levels = args.find(arg => arg.startsWith('--levels='))?.split('=')[1];
    const hskLevels = levels ? levels.split(',').map(Number) : [1, 2, 3, 4, 5, 6];
    const maxWords = args.find(arg => arg.startsWith('--max='))?.split('=')[1];
    
    console.log(`🚀 Seeding HSK vocabulary (levels: ${hskLevels.join(', ')})...`);
    
    const progress = await seeder.seedDictionary({
      source: 'hsk',
      hskLevels,
      maxWords: maxWords ? parseInt(maxWords) : undefined,
      batchSize: 30, // Smaller batches for better reliability
      skipExisting: true,
    });

    console.log('\n✅ HSK seeding complete!');
    console.log(`   Processed: ${progress.processedWords}`);
    console.log(`   Successful: ${progress.successfulInserts}`);
    console.log(`   Failed: ${progress.failedInserts}`);
  } else if (command === 'frequency') {
    const maxWords = args.find(arg => arg.startsWith('--max='))?.split('=')[1] || '10000';
    const parallel = args.find(arg => arg.startsWith('--parallel='))?.split('=')[1] || '1';
    
    console.log(`🚀 Seeding frequency-based vocabulary (top ${maxWords} words)...`);
    console.log(`⚡ Parallel batches: ${parallel}`);
    
    const progress = await seeder.seedDictionary({
      source: 'frequency',
      maxWords: parseInt(maxWords),
      batchSize: 30, // Smaller batches for better reliability
      parallelBatches: parseInt(parallel),
      skipExisting: true,
    });

    console.log('\n✅ Frequency seeding complete!');
  } else if (command === 'all') {
    const maxWords = args.find(arg => arg.startsWith('--max='))?.split('=')[1];
    const parallel = args.find(arg => arg.startsWith('--parallel='))?.split('=')[1] || '1';
    
    console.log('🚀 Seeding comprehensive dictionary from all sources...');
    console.log(`⚡ Parallel batches: ${parallel}`);
    
    const progress = await seeder.seedDictionary({
      source: 'all',
      maxWords: maxWords ? parseInt(maxWords) : undefined,
      batchSize: 30, // Smaller batches for better reliability
      parallelBatches: parseInt(parallel),
      skipExisting: true,
    });

    console.log('\n✅ Comprehensive seeding complete!');
  } else if (command === 'cc-cedict') {
    console.log('🚀 Seeding from CC-CEDICT...');
    console.log('💡 Make sure CC-CEDICT file is at data/cc-cedict.txt');
    console.log('   Or set CC_CEDICT_PATH environment variable');
    
    const progress = await seeder.seedDictionary({
      source: 'cc-cedict',
      batchSize: 100, // CC-CEDICT entries are simpler
      skipExisting: true,
    });

    console.log('\n✅ CC-CEDICT seeding complete!');
  } else {
    console.log(`
🔥 Comprehensive Dictionary Seeding

Usage:
  npm run seed:dictionary hsk [--levels=1,2,3] [--max=5000]
  npm run seed:dictionary frequency [--max=10000]
  npm run seed:dictionary all [--max=20000]
  npm run seed:dictionary cc-cedict

Commands:
  hsk          Seed HSK vocabulary (levels 1-6 by default)
  frequency    Seed top N most frequent words
  all          Seed from all sources (HSK + frequency + AI)
  cc-cedict    Seed from CC-CEDICT file

Options:
  --levels=N,M      HSK levels to include (default: 1,2,3,4,5,6)
  --max=N           Maximum words to seed (default: unlimited)
  --parallel=N      Process N batches in parallel (default: 1, recommended: 2-5)

Examples:
  npm run seed:dictionary hsk --levels=1,2,3
  npm run seed:dictionary frequency --max=50000 --parallel=3
  npm run seed:dictionary all --max=100000 --parallel=5

Note: Requires DEEPSEEK_API_KEY in .env.local
      CC-CEDICT file should be at data/cc-cedict.txt (optional)
`);
  }
}

main().catch(console.error);

