import { MAX_CONTEXT_MESSAGE_LENGTH } from '@writehand/contracts';

/**
 * Context limits. These are starting values for the first implementation, not measured
 * product limits, and are defined only here. Not a token count.
 */
export interface ContextPolicy {
  readonly version: number;
  readonly maxMessages: number;
  /** Limit for the total context text, in UTF-16 code units. */
  readonly maxTotalLength: number;
  /**
   * Limit for one message's text; a longer message is shortened to it. At most
   * `maxTotalLength`, so that the message being replied to always fits.
   */
  readonly maxMessageLength: number;
}

export const DEFAULT_CONTEXT_POLICY: ContextPolicy = Object.freeze({
  version: 2,
  maxMessages: 20,
  maxTotalLength: 60_000,
  maxMessageLength: MAX_CONTEXT_MESSAGE_LENGTH,
});
