import { AlignedWord } from './alignment.model';

/** Languages written without spaces between words (mirrors NO_SPACE_SCRIPTS in src/server/tokenize.ts). */
const NO_SPACE_LANGS = new Set(['zh', 'lzh', 'yue', 'wuu', 'ja', 'th', 'lo', 'km', 'my']);

export function isNoSpaceLang(lang: string): boolean {
  return NO_SPACE_LANGS.has(lang.trim().split(/[-_]/)[0].toLowerCase());
}

export interface Gap {
  /** Whether whitespace precedes the token. */
  space: boolean;
  /** The newlines in that whitespace ("" for none), rendered as line breaks. */
  breaks: string;
}

/**
 * For each token, the whitespace that precedes it in the original text, so
 * "I've", "¡Socorro," and "道可道，" render as written instead of with a
 * space between every token, and line breaks are kept. Falls back to a space
 * between tokens when the text is missing or a token can't be located (e.g.
 * older saved results).
 */
export function precedingGaps(text: string | null | undefined, words: AlignedWord[]): Gap[] {
  let cursor = 0;
  return words.map((w, i) => {
    const pos = text ? text.indexOf(w.word, cursor) : -1;
    if (pos < 0) {
      return { space: i > 0, breaks: '' };
    }
    const gap = text!.slice(cursor, pos);
    cursor = pos + w.word.length;
    if (i === 0) {
      return { space: false, breaks: '' };
    }
    return { space: /\s/.test(gap), breaks: '\n'.repeat(gap.split(/\r\n|\r|\n/).length - 1) };
  });
}
