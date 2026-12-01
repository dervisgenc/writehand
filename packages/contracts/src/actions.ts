import { z } from 'zod';

import type { ContextSnapshot } from './context';
import type { TargetLanguage } from './languages';
import type { ComposerRef, ThreadRef } from './mail';

export const OPERATIONS = ['revise', 'translate', 'reply', 'compose'] as const;
export type Operation = (typeof OPERATIONS)[number];

/**
 * Operations whose source is the user's instruction: a reply to the conversation
 * (`reply`) and a new email without context (`compose`). The others work on existing text.
 */
export function isInstructionOperation(operation: Operation): operation is 'reply' | 'compose' {
  return operation === 'reply' || operation === 'compose';
}

export const TONES = ['neutral', 'formal', 'friendly'] as const;
export type Tone = (typeof TONES)[number];

export type SourceOrigin = 'panel' | 'draft' | 'draft-selection' | 'received-message';

/**
 * Where the result is written in an open draft. Replacing a selection cannot be
 * represented without a `selectionId`.
 */
export type ComposerApplyTarget =
  | {
      readonly mode: 'replace-selection';
      readonly composerRef: ComposerRef;
      readonly expectedRevision: number;
      readonly selectionId: string;
    }
  | {
      readonly mode: 'replace-body' | 'insert-empty';
      readonly composerRef: ComposerRef;
      readonly expectedRevision: number;
    };

/**
 * Opens a new reply to a received message with the result (an Outlook add-in in read mode).
 * Nothing existing is overwritten and nothing is sent; the user edits or discards the reply.
 * It is never derived automatically: the user chooses it in the panel.
 */
export interface ReplyApplyTarget {
  readonly mode: 'create-reply';
  readonly threadRef: ThreadRef;
  /** The message replied to; it must still be the open one. */
  readonly messageKey: string;
  readonly expectedThreadRevision: number;
}

/** Where the result is written: an open draft, or a new reply to the open message. */
export type ApplyTarget = ComposerApplyTarget | ReplyApplyTarget;

export type ApplyMode = ApplyTarget['mode'];

export function isComposerTarget(target: ApplyTarget): target is ComposerApplyTarget {
  return target.mode !== 'create-reply';
}

/** A part of a text, by position: `start` and `end` as in `String.prototype.slice`. */
export interface TextPart {
  readonly start: number;
  readonly end: number;
}

/**
 * The part of `text` between `start` and `end` without the blank space around it, or `null`
 * when nothing but blank space is there.
 */
export function partOf(text: string, start: number, end: number): TextPart | null {
  let from = Math.max(0, Math.min(start, end));
  let to = Math.min(text.length, Math.max(start, end));
  while (from < to && /\s/.test(text.charAt(from))) from += 1;
  while (to > from && /\s/.test(text.charAt(to - 1))) to -= 1;
  return from < to ? { start: from, end: to } : null;
}

/** `text` with `part` replaced by `replacement` (trimmed), and the part the replacement now takes. */
export function replacePart(
  text: string,
  part: TextPart,
  replacement: string,
): { readonly text: string; readonly part: TextPart } {
  const inserted = replacement.trim();
  return {
    text: text.slice(0, part.start) + inserted + text.slice(part.end),
    part: { start: part.start, end: part.start + inserted.length },
  };
}

/**
 * A requested change to a finished result (e.g. turn it into a table, shorten it).
 * The original task stays as context; the change is applied to the previous result.
 */
export interface Refinement {
  readonly instruction: string;
  readonly previous: string;
  /**
   * Only this part of `previous` changes: the model writes its replacement, and the rest of the
   * result stays exactly as it was. Without it the whole result is reworked.
   */
  readonly part?: TextPart;
}

export const REFINEMENTS = ['table', 'list', 'chart', 'shorter', 'formal', 'friendly'] as const;
export type RefinementKind = (typeof REFINEMENTS)[number];
export const MAX_REFINEMENT_LENGTH = 500;

/** Refinements that need formatting; offered only for results written to the whole draft. */
export const RICH_REFINEMENTS: readonly RefinementKind[] = ['table', 'list', 'chart'];

/** Explicit instructions for the model; the UI labels are localized. */
export const REFINEMENT_INSTRUCTIONS: Readonly<Record<RefinementKind, string>> = {
  table:
    'Present the key facts or figures as a Markdown table where that makes them easier to read. Keep the greeting, the surrounding sentences and the sign-off as normal text.',
  list: 'Restructure the main content into concise bullet points. Keep the greeting and the sign-off as normal lines.',
  chart:
    'Add a bar chart (a ```chart block) that visualises the numbers already in the text, where it fits best. Use only numbers that appear in the text. If there are fewer than two comparable numbers, leave the text unchanged.',
  shorter:
    'Make it noticeably shorter and more concise while keeping every important fact, request and date.',
  formal:
    'Rewrite it in a clearly more formal and professional register, as in official business correspondence: the formal form of address, a formal greeting and closing in the language of the text, precise vocabulary and complete sentences, with no contractions, colloquialisms or emoji. Keep every fact, request and date.',
  friendly:
    'Rewrite it in a noticeably warmer and friendlier tone while staying professional and well written. Keep every fact, request and date.',
};

/**
 * Validated, immutable action record. It is an independent copy of the data, not a
 * reference to the on-screen Vue object. No prompt is built at this stage.
 */
export interface PreparedAction {
  readonly requestId: string;
  readonly sessionId: string;
  readonly formRevision: number;
  readonly operation: Operation;
  readonly source: {
    readonly origin: SourceOrigin;
    readonly text: string;
  };
  /** The user's request when drafting a reply; never merged with the email content. */
  readonly instruction: string;
  /** Set only for translation; replies and new emails follow the conversation or instruction language. */
  readonly targetLanguage: TargetLanguage | null;
  readonly tone: Tone;
  /**
   * The user picked `tone` for this work. Their latest choice comes before their standing
   * preferences; a tone kept from the settings does not.
   */
  readonly toneChosen: boolean;
  readonly context: ContextSnapshot | null;
  /** Immutable copy of the target at preparation time. The session owns the current target. */
  readonly target: ApplyTarget | null;
  /** When set, the previous result is changed with this instruction. */
  readonly refinement: Refinement | null;
  readonly createdAt: string;
}

/** Result record validated before it is accepted into the preview. */
export const previewCandidateSchema = z
  .object({
    requestId: z.string().min(1).max(128),
    sessionId: z.string().min(1).max(128),
    formRevision: z.number().int().nonnegative(),
    text: z.string(),
    /** Marks a sample result from the development source. */
    sample: z.boolean(),
  })
  .strict();

export type PreviewCandidate = z.infer<typeof previewCandidateSchema>;
