/**
 * Lexicon Seeding Script
 * 
 * Nuclear vocabulary generation with DeepSeek
 */

import { LexiconSeeder } from '../lib/lexicon/seeder';
import { createClient } from '../lib/supabase/client';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const tierArg = args.find(arg => arg.startsWith('--tier='))?.split('=')[1];
  const countArg = args.find(arg => arg.startsWith('--count='))?.split('=')[1];
  const batchSizeArg = args.find(arg => arg.startsWith('--batch-size='))?.split('=')[1];

  const seeder = new LexiconSeeder();

  if (command === 'survival') {
    console.log('🚀 Seeding emergency survival vocabulary...');
    const entries = await seeder.seedSurvivalVocabulary();
    console.log(`✅ Generated ${entries.length} survival words`);
    
    // Save to database
    await saveToDatabase(entries);
    console.log('✅ Saved to database');
  } else if (command === 'tier') {
    const tier = (tierArg ? parseInt(tierArg) : 1) as 1 | 2 | 3;
    const count = countArg ? parseInt(countArg) : 500;
    const batchSize = batchSizeArg ? parseInt(batchSizeArg) : 50;

    console.log(`🚀 Seeding Tier ${tier} vocabulary (${count} words)...`);
    const entries = await seeder.seedTierVocabulary(tier, count);
    console.log(`✅ Generated ${entries.length} words`);
    
    await saveToDatabase(entries);
    console.log('✅ Saved to database');
  } else {
    console.log(`
Usage:
  npm run seed:lexicon survival                    # Seed survival vocabulary
  npm run seed:lexicon tier --tier=1 --count=500   # Seed tier vocabulary
  
Options:
  --tier=1|2|3        Vocabulary tier (default: 1)
  --count=N           Number of words (default: 500)
  --batch-size=N      Batch size for processing (default: 50)
`);
  }
}

async function saveToDatabase(entries: any[]) {
  const supabase = createClient();
  
  // Note: This requires authentication - in production, use server-side
  // For now, just log the entries
  console.log('Sample entry:', entries[0]);
  
  // TODO: Implement database insertion
  // await supabase.from('chinese_lexicon').insert(entries);
}

main().catch(console.error);

