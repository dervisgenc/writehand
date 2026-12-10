import type { MessageSnapshot } from '@writehand/contracts';

import { normalizeContextText, toComparisonLines } from './normalize-text';

/**
 * Paragraphs shorter than this, such as greetings and sign-offs, are never treated as repeated
 * text: they cost little and often differ only slightly.
 */
export const MIN_REPEATED_LENGTH = 40;

/** Normalized context text separates paragraphs with one blank line. */
function paragraphsOf(text: string): string[] {
  return text.split(/\n{2,}/u).filter((paragraph) => paragraph.trim() !== '');
}

function paragraphKey(paragraph: string): string {
  return toComparisonLines(paragraph).join('\n');
}

/**
 * Long paragraphs that open two or more messages, each followed by more text: the notices mail
 * systems put at the top of a message, such as an external-sender or phishing warning. They say
 * nothing about the conversation. A message that is only that paragraph does not count, so two
 * copies of one short message are never taken for a notice.
 */
export function sharedOpenings(messages: readonly MessageSnapshot[]): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const message of messages) {
    const texts = message.blocks
      .filter((block) => block.kind !== 'signature')
      .map((block) => normalizeContextText(block.text).trim())
      .filter((text) => text !== '');
    const paragraphs = texts.flatMap(paragraphsOf);
    const opening = paragraphs[0];
    if (opening === undefined || paragraphs.length < 2 || message.blocks[0]?.kind === 'quote') continue;
    const key = paragraphKey(opening);
    if (key.length >= MIN_REPEATED_LENGTH) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 2).map(([key]) => key));
}

/**
 * Leaves out the long paragraphs found in `seen` or among `notices`, and adds the ones it keeps to
 * `seen`. With `keepAll` (text the user edited) nothing is left out.
 */
export function withoutRepeatedParagraphs(
  text: string,
  seen: Set<string>,
  notices: ReadonlySet<string>,
  keepAll = false,
): { readonly text: string; readonly removed: number } {
  const kept: string[] = [];
  let removed = 0;
  for (const paragraph of paragraphsOf(text)) {
    const key = paragraphKey(paragraph);
    const isLong = key.length >= MIN_REPEATED_LENGTH;
    if (!keepAll && isLong && (seen.has(key) || notices.has(key))) {
      removed += 1;
      continue;
    }
    if (isLong) seen.add(key);
    kept.push(paragraph);
  }
  return { text: kept.join('\n\n'), removed };
}

/** The comparison keys of the text's paragraphs, short ones included. */
export function paragraphKeys(text: string): string[] {
  return paragraphsOf(text).map(paragraphKey);
}

/** Adds the long paragraphs of text that is now in the context to `seen`. */
export function rememberParagraphs(text: string, seen: Set<string>): void {
  for (const paragraph of paragraphsOf(text)) {
    const key = paragraphKey(paragraph);
    if (key.length >= MIN_REPEATED_LENGTH) seen.add(key);
  }
}
