/**
 * Content Generation Script
 * 
 * CLI tool for bulk content generation
 */

import { BulkContentGenerator } from '../lib/content-engine/bulk-generator';
import { ContentGenerator } from '../lib/content-engine/generator';

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (command === 'foundation') {
    console.log('🚀 Generating foundation content...');
    const generator = new BulkContentGenerator();
    const content = await generator.generateFoundationContent();
    console.log(`✅ Generated ${content.length} content items`);
    console.log('Sample:', content[0]);
  } else if (command === 'expand') {
    console.log('🚀 Generating rapid expansion content...');
    const generator = new BulkContentGenerator();
    const content = await generator.generateRapidExpansionContent();
    console.log(`✅ Generated ${content.length} content items`);
  } else if (command === 'single') {
    const type = args[1] || 'conversation';
    const theme = args[2] || '日常对话';
    const level = args[3] || 'beginner';

    console.log(`🚀 Generating ${type} content...`);
    const generator = new ContentGenerator();
    
    if (type === 'conversation') {
      const content = await generator.generateConversation({
        targetLevel: level as any,
        contentType: 'conversation',
        theme,
      });
      console.log('✅ Generated:', content);
    } else if (type === 'vocabulary') {
      const content = await generator.generateVocabularySet(theme, level as any);
      console.log('✅ Generated:', content);
    }
  } else {
    console.log(`
Usage:
  npm run generate-content foundation    # Generate foundation content
  npm run generate-content expand         # Generate rapid expansion
  npm run generate-content single [type] [theme] [level]  # Generate single item
`);
  }
}

main().catch(console.error);

