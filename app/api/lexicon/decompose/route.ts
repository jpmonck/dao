/**
 * Character Decomposition API
 * 
 * Decomposes characters into components and provides learning aids
 */

import { NextRequest, NextResponse } from 'next/server';
import { CharacterDecomposer } from '@/lib/lexicon/character-decomposer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { character, type } = body;

    if (!character) {
      return NextResponse.json(
        { error: 'Character is required' },
        { status: 400 }
      );
    }

    const decomposer = new CharacterDecomposer();

    if (type === 'decomposition') {
      const decomposition = await decomposer.decomposeCharacter(character);
      return NextResponse.json({
        success: true,
        decomposition,
      });
    } else if (type === 'pronunciation') {
      const phoneticComponent = body.phonetic_component || character;
      const pattern = await decomposer.analyzePronunciationPattern(phoneticComponent);
      return NextResponse.json({
        success: true,
        pattern,
      });
    } else if (type === 'family') {
      const phoneticComponent = body.phonetic_component || character;
      const family = await decomposer.findPhoneticFamily(phoneticComponent);
      return NextResponse.json({
        success: true,
        family,
      });
    } else if (type === 'mnemonic') {
      const meaning = body.meaning || '';
      const mnemonics = await decomposer.generateMnemonic(character, meaning);
      return NextResponse.json({
        success: true,
        mnemonics,
      });
    } else {
      return NextResponse.json(
        { error: 'Invalid type. Use: decomposition, pronunciation, family, or mnemonic' },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('[Character Decomposition] Error:', error);
    return NextResponse.json(
      { error: 'Failed to decompose character' },
      { status: 500 }
    );
  }
}

