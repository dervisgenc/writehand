import {
  appError,
  err,
  isSameScope,
  isSameThread,
  ok,
  type AppError,
  type BlockRef,
  type ContextEdit,
  type ContextMessage,
  type ContextOmission,
  type ContextSelection,
  type ContextSnapshot,
  type MessageSnapshot,
  type Result,
  type ThreadRef,
  type ThreadSnapshot,
} from '@writehand/contracts';

import type { Clock, IdGenerator } from '../dependencies';
import { deepFreeze } from '../immutability';
import { DEFAULT_CONTEXT_POLICY, type ContextPolicy } from './context-policy';
import { isRelatedEntry, type HistoryEntry } from './message-history';
import { normalizeContextText, toComparisonLines } from './normalize-text';
import { orderMessages } from './order-messages';
import { isDuplicateQuote, quotableLineSequences } from './remove-duplicate-quotes';
import {
  paragraphKeys,
  rememberParagraphs,
  sharedOpenings,
  withoutRepeatedParagraphs,
} from './repeated-text';

export interface BuildContextInput {
  /** The conversation the session is bound to. If the snapshot belongs to another scope, the action stops. */
  readonly expectedThread: ThreadRef;
  /** Latest read of the open conversation; the active message and coverage come from here. */
  readonly snapshot: ThreadSnapshot;
  /**
   * Messages read earlier in this page session. Those from the same conversation or with
   * the same subject join the context by default; others join only if the user adds them.
   * Messages from another account are never used.
   */
  readonly history?: readonly HistoryEntry[];
  readonly selection: ContextSelection;
  /** Automatically removed signature/quote blocks that the user brought back. */
  readonly includedBlocks: readonly BlockRef[];
  /** Message texts the user edited in the context panel. */
  readonly edits?: readonly ContextEdit[];
  /**
   * Reply target the user picked explicitly when the connector could not identify the
   * active message. The snapshot's own active message takes precedence if present.
   */
  readonly replyTargetKey?: string | null;
  readonly policy?: ContextPolicy;
}

export interface BuildContextDependencies {
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

const BLOCK_SEPARATOR = '\n\n';

/** A message that may join the context, and which conversation it came from. */
interface Candidate {
  readonly message: MessageSnapshot;
  readonly subject: string | null;
  readonly conversation: ContextMessage['conversation'];
}

interface RenderOptions {
  readonly reincluded: ReadonlySet<string>;
  readonly edits: ReadonlyMap<string, string>;
  /** A longer message keeps its beginning and is marked as shortened. */
  readonly maxMessageLength: number;
  /** Notices mail systems put at the top of messages (`sharedOpenings`); left out everywhere. */
  readonly notices: ReadonlySet<string>;
}

interface RenderedSet {
  readonly messages: ContextMessage[];
  readonly omissions: ContextOmission[];
  readonly totalLength: number;
}

/** Marks the end of a message that was shortened; the same in every language. */
const SHORTENED_MARK = '[…]';
/** A cut is moved back to a line break when one is this close to the limit. */
const LINE_BREAK_REACH = 0.2;

/** The beginning of `text` up to `length`, ending at a line break when one is near. */
function cutAt(text: string, length: number): string {
  if (text.length <= length) return text;
  const cut = text.slice(0, length);
  const lineBreak = cut.lastIndexOf('\n');
  return (lineBreak >= length * (1 - LINE_BREAK_REACH) ? cut.slice(0, lineBreak) : cut).trimEnd();
}

/**
 * A message's text from its blocks, at most `maxLength` long with the mark. A longer text keeps
 * its beginning, which in a reply is the newest text; the end is usually older quoted mail.
 */
function joinBlocks(blocks: readonly string[], maxLength: number): { text: string; shortened: boolean } {
  const text = blocks.join(BLOCK_SEPARATOR);
  if (text.length <= maxLength) {
    return { text, shortened: false };
  }
  const kept = cutAt(text, maxLength - BLOCK_SEPARATOR.length - SHORTENED_MARK.length);
  return { text: [kept, SHORTENED_MARK].filter(Boolean).join(BLOCK_SEPARATOR), shortened: true };
}

function blockKey(messageKey: string, blockIndex: number): string {
  return `${messageKey}\u0000${blockIndex}`;
}

/**
 * Turns the selected set of messages into context text, in the given order of importance.
 * Duplicate quotes are judged against the other messages in the set, so the quote of a message
 * left out is not dropped as "already in context". A long paragraph is kept only where it first
 * appears, so a reply chain's repeated text and a notice repeated in every message are sent once
 * at most. Text the user edited is taken as is (normalized).
 */
function renderMessages(candidates: readonly Candidate[], options: RenderOptions): RenderedSet {
  const sequencesByMessage = new Map(
    candidates.map(({ message }) => [message.messageKey, quotableLineSequences(message)] as const),
  );
  const rendered: ContextMessage[] = [];
  const omissions: ContextOmission[] = [];
  /** Long paragraphs already in the context; candidates come in order of importance. */
  const seen = new Set<string>();
  let totalLength = 0;

  for (const { message, subject, conversation } of candidates) {
    const edited = options.edits.get(message.messageKey);
    const kept: string[] = [];
    if (edited !== undefined) {
      kept.push(normalizeContextText(edited).trim());
    } else {
      const otherSequences = candidates
        .filter(({ message: other }) => other.messageKey !== message.messageKey)
        .flatMap(({ message: other }) => sequencesByMessage.get(other.messageKey) ?? []);
      message.blocks.forEach((block, blockIndex) => {
        const isReincluded = options.reincluded.has(blockKey(message.messageKey, blockIndex));
        if (!isReincluded && block.certainty === 'certain') {
          if (block.kind === 'signature') {
            omissions.push({ messageKey: message.messageKey, blockIndex, reason: 'signature' });
            return;
          }
          if (block.kind === 'quote' && isDuplicateQuote(block.text, otherSequences)) {
            omissions.push({ messageKey: message.messageKey, blockIndex, reason: 'duplicate-quote' });
            return;
          }
        }
        const blockText = normalizeContextText(block.text);
        if (blockText.length > 0) {
          kept.push(blockText);
        }
      });
    }

    // Repeats within the message count too; only what remains after shortening counts as seen,
    // so a paragraph cut off with a message's end is still taken from another message.
    const seenHere = new Set(seen);
    let repeated = 0;
    const unique = kept
      .map((blockText) => {
        const result = withoutRepeatedParagraphs(blockText, seenHere, options.notices, edited !== undefined);
        repeated += result.removed;
        return result.text;
      })
      .filter((blockText) => blockText !== '');
    if (repeated > 0) {
      omissions.push({ messageKey: message.messageKey, reason: 'repeated-text' });
    }
    const { text, shortened } = joinBlocks(unique, options.maxMessageLength);
    if (shortened) {
      omissions.push({ messageKey: message.messageKey, reason: 'shortened' });
    }
    rememberParagraphs(text, seen);
    totalLength += text.length;
    rendered.push({
      messageKey: message.messageKey,
      senderLabel: message.senderLabel,
      sentAt: message.sentAt,
      sentAtText: message.sentAtText,
      subject,
      conversation,
      edited: edited !== undefined,
      text,
    });
  }

  return { messages: rendered, omissions, totalLength };
}

function removeDuplicateMessages(messages: readonly MessageSnapshot[]): {
  unique: MessageSnapshot[];
  omissions: ContextOmission[];
} {
  const seen = new Set<string>();
  const unique: MessageSnapshot[] = [];
  const omissions: ContextOmission[] = [];
  for (const message of messages) {
    if (seen.has(message.messageKey)) {
      omissions.push({ messageKey: message.messageKey, reason: 'duplicate-message' });
    } else {
      seen.add(message.messageKey);
      unique.push(message);
    }
  }
  return { unique, omissions };
}

/**
 * Collects the open conversation's messages and the history messages into one list.
 * If a message appears in both, the current read wins. Order: first-read order from the
 * history, then the display order of current messages not yet in the history.
 */
function collectCandidates(
  snapshot: ThreadSnapshot,
  unique: readonly MessageSnapshot[],
  history: readonly HistoryEntry[],
): Candidate[] {
  const current = new Set(unique.map((message) => message.messageKey));
  const sameAccount = history.filter((entry) => isSameScope(entry.threadRef.scope, snapshot.ref.scope));
  const historyOrder = new Map(sameAccount.map((entry) => [entry.message.messageKey, entry.order]));
  const afterHistory = Math.max(-1, ...historyOrder.values()) + 1;

  const ranked = [
    ...unique.map((message) => ({
      rank: historyOrder.get(message.messageKey) ?? afterHistory + message.displayOrder,
      candidate: { message, subject: snapshot.subject, conversation: 'current' as const },
    })),
    ...sameAccount
      .filter((entry) => !current.has(entry.message.messageKey))
      .map((entry) => ({
        rank: entry.order,
        candidate: {
          message: entry.message,
          subject: entry.subject,
          conversation: isRelatedEntry(entry, snapshot.ref, snapshot.subject)
            ? ('current' as const)
            : ('other' as const),
        },
      })),
  ].sort((a, b) => a.rank - b.rank);

  // Display orders from different reads are not comparable; the merged order is renumbered.
  return ranked.map(({ candidate }, displayOrder) => ({
    ...candidate,
    message: { ...candidate.message, displayOrder },
  }));
}

/** Orders by synthetic or real dates; candidate metadata is kept. */
function orderCandidates(candidates: readonly Candidate[]) {
  const byMessage = new Map(candidates.map((candidate) => [candidate.message, candidate]));
  const { ordered, ordering } = orderMessages(candidates.map((candidate) => candidate.message));
  return {
    ordered: ordered.flatMap((message) => byMessage.get(message) ?? []),
    ordering,
  };
}

/** Puts the active message first, then older messages from nearest to farthest, then newer ones. */
function rankByProximity(ordered: readonly Candidate[], activeMessageKey: string | null): Candidate[] {
  const activeIndex = ordered.findIndex(({ message }) => message.messageKey === activeMessageKey);
  const anchor = activeIndex >= 0 ? activeIndex : ordered.length - 1;
  return [...ordered.slice(0, anchor + 1).reverse(), ...ordered.slice(anchor + 1)];
}

function tooLarge(details: Record<string, number>): AppError {
  return appError('CONTEXT_TOO_LARGE', { field: 'context', details });
}

/** Only a message with at least this much text is checked for being quoted elsewhere. */
const MIN_QUOTED_LENGTH = 40;

function containsSequence(lines: readonly string[], sequence: readonly string[]): boolean {
  for (let start = 0; start + sequence.length <= lines.length; start += 1) {
    if (sequence.every((line, offset) => lines[start + offset] === line)) return true;
  }
  return false;
}

/**
 * Would the message's text be in the context twice? `rendered` is the context with it: in a reply
 * chain each message quotes the ones before it, and a quote is dropped only when every message it
 * quotes is in the context, so the newest messages often carry the older ones. A message the user
 * edited, and a very short one, are never judged so.
 */
function isQuotedElsewhere(candidate: Candidate, rendered: RenderedSet, options: RenderOptions): boolean {
  const key = candidate.message.messageKey;
  if (options.edits.has(key)) return false;
  // Everything it says is already there, paragraph by paragraph: what is left after its repeated
  // paragraphs went (a greeting, a quote's From/Sent lines) is in another message too. A short
  // new sentence is in no other message, so it keeps the message.
  const text = rendered.messages.find((message) => message.messageKey === key)?.text ?? '';
  if (text === '') return true;
  const hadRepeats = rendered.omissions.some(
    (omission) => omission.messageKey === key && omission.reason === 'repeated-text',
  );
  if (hadRepeats) {
    const elsewhere = new Set(
      rendered.messages
        .filter((other) => other.messageKey !== key)
        .flatMap((other) => paragraphKeys(other.text)),
    );
    if (paragraphKeys(text).every((paragraph) => elsewhere.has(paragraph))) return true;
  }
  const sequences = quotableLineSequences(candidate.message).filter(
    (sequence) => sequence.join('\n').length >= MIN_QUOTED_LENGTH,
  );
  return rendered.messages.some(
    (other) =>
      other.messageKey !== key &&
      sequences.some((sequence) => containsSequence(toComparisonLines(other.text), sequence)),
  );
}

/**
 * Applies the selection and fits it into the limits without asking the user to trim it. The
 * message being replied to (or the latest one) always comes first, shortened if it is too long.
 * Messages the user explicitly added from other conversations follow; they are never left out
 * silently (an error is returned if they do not fit). Then the conversation's other messages
 * are taken by proximity to the active message: one whose text would then be in the context twice
 * is not added, and one that does not fit is left out while the next ones are still tried.
 */
function selectCandidates(
  ordered: readonly Candidate[],
  input: { selection: ContextSelection; activeMessageKey: string | null; policy: ContextPolicy },
  options: RenderOptions,
): Result<{ included: Candidate[]; omissions: ContextOmission[] }, AppError> {
  const excluded = new Set(input.selection.excluded);
  const added = new Set(input.selection.included);
  const omissions: ContextOmission[] = [];
  const explicit: Candidate[] = [];
  const defaults: Candidate[] = [];

  for (const candidate of ordered) {
    const key = candidate.message.messageKey;
    if (excluded.has(key)) {
      if (candidate.conversation === 'current') {
        omissions.push({ messageKey: key, reason: 'user-excluded' });
      }
    } else if (candidate.conversation === 'current') {
      defaults.push(candidate);
    } else if (added.has(key)) {
      explicit.push(candidate);
    }
  }

  if (explicit.length === 0 && defaults.length === 0) {
    return err(appError('CONTEXT_REQUIRED', { field: 'context' }));
  }
  const { policy } = input;
  const [first, ...rest] = rankByProximity(defaults, input.activeMessageKey);
  const included = [...(first === undefined ? [] : [first]), ...explicit];
  if (included.length > policy.maxMessages) {
    return err(tooLarge({ limit: policy.maxMessages, count: explicit.length }));
  }
  const requiredLength = renderMessages(included, options).totalLength;
  if (requiredLength > policy.maxTotalLength) {
    return err(tooLarge({ limit: policy.maxTotalLength, length: requiredLength }));
  }

  for (const [index, candidate] of rest.entries()) {
    const key = candidate.message.messageKey;
    if (included.length >= policy.maxMessages) {
      for (const left of rest.slice(index)) {
        omissions.push({ messageKey: left.message.messageKey, reason: 'message-limit' });
      }
      break;
    }
    const withCandidate = renderMessages([...included, candidate], options);
    if (isQuotedElsewhere(candidate, withCandidate, options)) {
      omissions.push({ messageKey: key, reason: 'quoted-elsewhere' });
      continue;
    }
    if (withCandidate.totalLength > policy.maxTotalLength) {
      omissions.push({ messageKey: key, reason: 'size-limit' });
      continue;
    }
    included.push(candidate);
  }

  return ok({ included, omissions });
}

/**
 * Builds an immutable context from the open conversation and related messages read in the
 * session, according to the selection and the policy. Makes no network requests and writes
 * no new sentences. IDs and the clock are injected, so the same input yields the same content.
 */
export function buildContext(
  input: BuildContextInput,
  dependencies: BuildContextDependencies,
): Result<ContextSnapshot, AppError> {
  const policy = input.policy ?? DEFAULT_CONTEXT_POLICY;
  const { snapshot } = input;

  if (!isSameThread(input.expectedThread, snapshot.ref)) {
    return err(appError('THREAD_CHANGED', { field: 'context' }));
  }

  const { unique, omissions: duplicateOmissions } = removeDuplicateMessages(snapshot.messages);
  const candidates = collectCandidates(snapshot, unique, input.history ?? []);
  if (candidates.length === 0) {
    return err(appError('CONTEXT_REQUIRED', { field: 'context' }));
  }

  const activeMessageKey = snapshot.activeMessageKey ?? input.replyTargetKey ?? null;
  const options: RenderOptions = {
    reincluded: new Set(input.includedBlocks.map((block) => blockKey(block.messageKey, block.blockIndex))),
    edits: new Map((input.edits ?? []).map((edit) => [edit.messageKey, edit.text])),
    maxMessageLength: Math.min(policy.maxMessageLength, policy.maxTotalLength),
    notices: sharedOpenings(candidates.map(({ message }) => message)),
  };
  const selection = selectCandidates(
    orderCandidates(candidates).ordered,
    { selection: input.selection, activeMessageKey, policy },
    options,
  );
  if (!selection.ok) {
    return selection;
  }

  // Rendered in the order of importance the selection used, so each text is kept where it was
  // judged; listed in date order.
  const rendered = renderMessages(selection.value.included, options);
  const { ordered, ordering } = orderCandidates(selection.value.included);
  const byKey = new Map(rendered.messages.map((message) => [message.messageKey, message]));
  const messages = ordered.flatMap(({ message }) => byKey.get(message.messageKey) ?? []);
  const includedKeys = new Set(ordered.map(({ message }) => message.messageKey));

  return ok(
    deepFreeze({
      contextId: dependencies.ids.next(),
      threadRef: snapshot.ref,
      threadRevision: snapshot.revision,
      activeMessageKey:
        activeMessageKey !== null && includedKeys.has(activeMessageKey) ? activeMessageKey : null,
      ordering,
      messages,
      coverage: { ...snapshot.coverage, reasons: [...snapshot.coverage.reasons] },
      omissions: [...duplicateOmissions, ...selection.value.omissions, ...rendered.omissions],
      policyVersion: policy.version,
      createdAt: dependencies.clock.now(),
    }),
  );
}
