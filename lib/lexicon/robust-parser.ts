/**
 * Robust JSON Parser with Error Recovery
 * 
 * Handles malformed JSON from DeepSeek with multiple recovery strategies
 */

export class RobustJSONParser {
  /**
   * Parse lexicon response with multiple fallback strategies
   */
  static parseLexiconResponse(text: string): any[] {
    try {
      // Strategy 1: Direct JSON parse
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed;
      }
      // If it's a single object, wrap it
      return [parsed];
    } catch (error) {
      console.warn('⚠️  Direct JSON parse failed, attempting recovery...');
      return this.recoverMalformedJSON(text);
    }
  }

  /**
   * Recover from malformed JSON using multiple strategies
   */
  private static recoverMalformedJSON(text: string): any[] {
    // Strategy 1: Extract JSON array with regex
    const arrayMatch = text.match(/\[[\s\S]*?\]/);
    if (arrayMatch) {
      try {
        const fixed = this.fixCommonJSONErrors(arrayMatch[0]);
        const parsed = JSON.parse(fixed);
        if (Array.isArray(parsed)) {
          console.log('✅ Recovered via array extraction');
          return parsed;
        }
      } catch (e) {
        console.warn('⚠️  Array extraction failed, trying object sequence...');
      }
    }

    // Strategy 2: Extract individual JSON objects
    const objectMatches = this.extractJSONObjects(text);
    if (objectMatches.length > 0) {
      console.log(`✅ Recovered ${objectMatches.length} objects via extraction`);
      return objectMatches;
    }

    // Strategy 3: Try to fix and parse line by line
    return this.manualParseEntries(text);
  }

  /**
   * Extract JSON objects from text
   */
  private static extractJSONObjects(text: string): any[] {
    const objects: any[] = [];
    let depth = 0;
    let start = -1;
    let braceCount = 0;

    for (let i = 0; i < text.length; i++) {
      if (text[i] === '{') {
        if (depth === 0) start = i;
        depth++;
        braceCount++;
      } else if (text[i] === '}') {
        depth--;
        braceCount--;
        if (depth === 0 && start !== -1) {
          const objStr = text.substring(start, i + 1);
          try {
            const fixed = this.fixCommonJSONErrors(objStr);
            const parsed = JSON.parse(fixed);
            if (parsed && typeof parsed === 'object') {
              objects.push(parsed);
            }
          } catch (e) {
            // Skip invalid objects
          }
          start = -1;
        }
      }
    }

    return objects;
  }

  /**
   * Fix common JSON errors
   */
  private static fixCommonJSONErrors(jsonString: string): string {
    let fixed = jsonString;

    // Fix trailing commas before } or ]
    fixed = fixed.replace(/,\s*}/g, '}');
    fixed = fixed.replace(/,\s*]/g, ']');

    // Fix missing quotes around keys (but preserve already-quoted keys)
    fixed = fixed.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g, '$1"$2":');

    // Fix single quotes to double quotes (but be careful with apostrophes)
    fixed = fixed.replace(/'/g, '"');

    // Fix unescaped quotes in string values (simplified approach)
    // This is tricky - we'll try to preserve valid quotes
    fixed = fixed.replace(/([^\\])"([^",:}\]]+)"([^,:\]}])/g, '$1\\"$2\\"$3');

    // Remove comments (// style)
    fixed = fixed.replace(/\/\/.*$/gm, '');

    // Remove extra whitespace
    fixed = fixed.replace(/\s+/g, ' ').trim();

    return fixed;
  }

  /**
   * Manual parsing as last resort
   */
  private static manualParseEntries(text: string): any[] {
    const entries: any[] = [];
    const lines = text.split('\n');

    for (const line of lines) {
      if (line.includes('{') && line.includes('}')) {
        try {
          const fixed = this.fixCommonJSONErrors(line);
          const entry = JSON.parse(fixed);
          if (entry && typeof entry === 'object' && entry.simplified) {
            entries.push(entry);
          }
        } catch (e) {
          // Skip invalid entries
        }
      }
    }

    if (entries.length > 0) {
      console.log(`✅ Recovered ${entries.length} entries via manual parsing`);
    }

    return entries;
  }
}

