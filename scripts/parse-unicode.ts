/**
 * Unicode Parser Script
 * 
 * Downloads and parses Unicode data to extract all CJK characters
 */

import { UnicodeParser } from '../lib/characters/unicode-parser';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Unicode data lands in the shared character tables, which RLS makes read-only
  // for the anon key; writing them needs the service role (013_public_content_rls.sql).
  // `download` only fetches the source file, so it works without a key.
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (command !== 'download' && (!supabaseUrl || !supabaseKey)) {
    console.error("❌ SUPABASE_SERVICE_ROLE_KEY not found in .env.local");
    console.error("   Please set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const parser = new UnicodeParser(supabaseUrl ?? '', supabaseKey ?? '');

  if (command === 'download') {
    const outputPath = args[1] || 'UnicodeData.txt';
    await parser.downloadUnicodeData(outputPath);
    console.log('✅ Download complete!');
  } else if (command === 'parse') {
    const filePath = args[1] || 'UnicodeData.txt';
    
    if (!require('fs').existsSync(filePath)) {
      console.error(`❌ File not found: ${filePath}`);
      console.error('   Run: npm run parse:unicode download');
      process.exit(1);
    }

    console.log(`📖 Parsing ${filePath}...`);
    const characters = await parser.parseUnicodeData(filePath);
    
    console.log(`\n📊 Character counts by block:`);
    const counts = parser.getCharacterCounts(characters);
    Object.entries(counts).forEach(([block, count]) => {
      console.log(`   ${block}: ${count}`);
    });

    const insert = args.includes('--insert');
    if (insert) {
      console.log('\n💾 Inserting into database...');
      await parser.batchInsertCharacters(characters);
    } else {
      console.log('\n💡 Add --insert flag to save to database');
      console.log(`   Example: npm run parse:unicode parse ${filePath} --insert`);
    }
  } else {
    console.log(`
Usage:
  npm run parse:unicode download [output.txt]     # Download UnicodeData.txt
  npm run parse:unicode parse [file.txt] --insert # Parse and insert into database
  
Examples:
  npm run parse:unicode download
  npm run parse:unicode parse UnicodeData.txt --insert
  
Note: Requires Supabase credentials in .env.local
`);
  }
}

main().catch(console.error);

