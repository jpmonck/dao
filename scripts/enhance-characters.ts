/**
 * Character Enhancement Script
 * 
 * Enhances characters with DeepSeek-generated data
 */

import { CharacterEnhancer } from '../lib/characters/enhancer';
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Writing the shared character tables is service-role work: RLS lets anyone
  // read them and only the service role write them (scripts/013_public_content_rls.sql).
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error("❌ SUPABASE_SERVICE_ROLE_KEY not found in .env.local");
    console.error("   The anon key cannot write shared content; see 013_public_content_rls.sql");
    process.exit(1);
  }

  if (!process.env.DEEPSEEK_API_KEY) {
    console.error('❌ DEEPSEEK_API_KEY not found in .env.local');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const enhancer = new CharacterEnhancer();

  if (command === 'tier1') {
    // Enhance Tier 1 characters (essential core)
    console.log('🚀 Enhancing Tier 1 characters (essential core)...');
    
    const { data: characters } = await supabase
      .from('characters')
      .select('id, character')
      .or('hsk_level.lte.2,frequency_rank.lte.2500')
      .limit(100); // Start with 100

    if (!characters || characters.length === 0) {
      console.log('⚠️  No characters found. Run parse:unicode first.');
      return;
    }

    console.log(`Found ${characters.length} Tier 1 characters to enhance`);

    for (let i = 0; i < characters.length; i++) {
      const char = characters[i];
      console.log(`\n[${i + 1}/${characters.length}] Enhancing: ${char.character}`);

      try {
        const enhancement = await enhancer.enhanceCharacter(char.character);

        // Save definitions
        if (enhancement.definitions.length > 0) {
          const definitions = enhancement.definitions.map(def => ({
            character_id: char.id,
            definition: def.definition,
            pinyin: def.pinyin,
            pinyin_tones: def.pinyin_tones,
            is_primary: def.is_primary,
            source: 'deepseek',
          }));

          await supabase.from('character_definitions').upsert(definitions, {
            onConflict: 'character_id,definition',
          });
        }

        // Save components
        if (enhancement.components.radical) {
          await supabase.from('character_components').upsert({
            character_id: char.id,
            component_character: enhancement.components.radical,
            component_type: 'radical',
            source: 'deepseek',
          }, {
            onConflict: 'character_id,component_character,component_type',
          });
        }

        // Save learning aids
        if (enhancement.mnemonic) {
          await supabase.from('character_learning_aids').upsert({
            character_id: char.id,
            aid_type: 'mnemonic',
            content: enhancement.mnemonic,
            source: 'deepseek',
          }, {
            onConflict: 'character_id,aid_type',
          });
        }

        console.log(`✅ Enhanced ${char.character}`);
      } catch (error) {
        console.error(`❌ Error enhancing ${char.character}:`, error);
      }

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log('\n✅ Tier 1 enhancement complete!');
  } else {
    console.log(`
Usage:
  npm run enhance:characters tier1    # Enhance Tier 1 characters
  
Note: Requires DEEPSEEK_API_KEY in .env.local
`);
  }
}

main().catch(console.error);

