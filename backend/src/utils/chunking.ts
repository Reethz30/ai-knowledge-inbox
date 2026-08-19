import { env } from '../config';

export interface ChunkResult {
  content: string;
  index: number;
}

/**
 * Splits text into semantic units (paragraphs, sentences, or words).
 */
function splitIntoParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(p => p.length > 0);
}

function splitIntoSentences(text: string): string[] {
  // Matches sentence endings followed by whitespace, keeping delimiters attached
  const parts = text.match(/[^.!?]+(?:[.!?]+|$)/g);
  if (!parts) return [text];
  return parts.map(s => s.trim()).filter(s => s.length > 0);
}

/**
 * Intentional recursive sliding-window chunking strategy.
 * Keeps semantic units (sentences/paragraphs) intact while respecting chunkSize
 * and preserving chunkOverlap characters from previous chunk for context continuity.
 */
export function chunkText(text: string, customChunkSize?: number, customOverlap?: number): ChunkResult[] {
  const chunkSize = customChunkSize ?? env.chunkSize;
  const chunkOverlap = customOverlap ?? env.chunkOverlap;

  if (!text || text.trim().length === 0) {
    return [];
  }

  const cleanText = text.trim();
  
  // If the whole text fits in one chunk, return it directly
  if (cleanText.length <= chunkSize) {
    return [{ content: cleanText, index: 0 }];
  }

  const paragraphs = splitIntoParagraphs(cleanText);
  const rawSegments: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= chunkSize) {
      rawSegments.push(para);
    } else {
      // Split large paragraph into sentences
      const sentences = splitIntoSentences(para);
      for (const sent of sentences) {
        if (sent.length <= chunkSize) {
          rawSegments.push(sent);
        } else {
          // Fallback: split long sentence into word-based subsegments
          const words = sent.split(/\s+/);
          let current = '';
          for (const word of words) {
            if ((current + ' ' + word).trim().length <= chunkSize) {
              current = (current ? current + ' ' : '') + word;
            } else {
              if (current) rawSegments.push(current);
              current = word;
            }
          }
          if (current) rawSegments.push(current);
        }
      }
    }
  }

  // Merge segments into chunks with overlap
  const chunks: ChunkResult[] = [];
  let currentChunk = '';
  let chunkIndex = 0;

  for (const segment of rawSegments) {
    const candidate = currentChunk ? `${currentChunk}\n\n${segment}` : segment;

    if (candidate.length <= chunkSize) {
      currentChunk = candidate;
    } else {
      if (currentChunk.length > 0) {
        chunks.push({
          content: currentChunk.trim(),
          index: chunkIndex++,
        });

        // Compute overlap context from tail of currentChunk
        if (chunkOverlap > 0 && currentChunk.length > chunkOverlap) {
          const tail = currentChunk.slice(-chunkOverlap);
          const lastSpace = tail.indexOf(' ');
          const overlapText = lastSpace > 0 ? tail.slice(lastSpace + 1) : tail;
          currentChunk = `${overlapText}\n\n${segment}`;
        } else {
          currentChunk = segment;
        }
      } else {
        currentChunk = segment;
      }
    }
  }

  if (currentChunk.trim().length > 0) {
    chunks.push({
      content: currentChunk.trim(),
      index: chunkIndex,
    });
  }

  return chunks;
}

/**
 * Extracts clean, readable text from raw HTML content.
 * Strips script, style, nav, footer, header, wiki boilerplates, and media tags.
 */
export function extractTextFromHtml(html: string): string {
  if (!html) return '';

  return html
    // Remove scripts, styles, noscript, svg, canvas, iframe
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    // Remove header, footer, nav, aside elements with their contents
    .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '')
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '')
    .replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, '')
    // Remove Wikipedia & MediaWiki navigation, sidebars, footer, and category blocks
    .replace(/<div\b[^>]*id="(?:mw-navigation|siteNotice|footer|mw-panel|catlinks|p-lang|toc)"[^<]*(?:(?!<\/div>)<[^<]*)*<\/div>/gi, '')
    .replace(/<div\b[^>]*class="[^"]*(?:navbox|reflist|printfooter|catlinks|mw-jump-link|vector-header|vector-menu|vector-sticky-header|sidebar)[^"]*"[^<]*(?:(?!<\/div>)<[^<]*)*<\/div>/gi, '')
    .replace(/<table\b[^>]*class="[^"]*(?:infobox|navbox|metadata)[^"]*"[^<]*(?:(?!<\/table>)<[^<]*)*<\/table>/gi, '')
    // Add newlines before/after block-level tags
    .replace(/<\/(p|div|h[1-6]|li|tr|article|section|blockquote)>/gi, '\n\n')
    .replace(/<br\s*[\/]?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    // Strip remaining HTML tags
    .replace(/<[^>]+>/g, ' ')
    // Remove Wikipedia edit markers and bracketed citation numbers (e.g. [ edit ], [ 1 ], [ 14 ])
    .replace(/\[\s*edit\s*\]/gi, '')
    .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
    // Decode common HTML entities
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    // Remove lines with only bullet points / dots / noise
    .replace(/^[ \t]*[•·\.\-\|]+[ \t]*$/gm, '')
    // Normalize excessive horizontal whitespace and multiple newlines
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}