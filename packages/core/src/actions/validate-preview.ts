import {
  appError,
  previewCandidateSchema,
  replacePart,
  type AppError,
  type PreparedAction,
  type PreviewCandidate,
  type TextPart,
} from '@writehand/contracts';

import { ACTION_LIMITS } from './action-limits';

export type PreviewDecision =
  | {
      readonly status: 'accepted';
      readonly candidate: PreviewCandidate;
      /** The part a change to one part rewrote; `null` when the whole result is new. */
      readonly part: TextPart | null;
    }
  /** Belongs to another or an older action; silently ignored. */
  | { readonly status: 'ignored' }
  | { readonly status: 'rejected'; readonly error: AppError };

/**
 * Verifies that an incoming result belongs to the current action and has an acceptable
 * size. A result whose IDs do not match never reaches the preview; it is never interpreted
 * as HTML, only plain text is accepted. For a change to one part, the model's text replaces
 * that part: the accepted candidate carries the whole result, and `part` says where the new
 * text is.
 */
export function validatePreviewCandidate(
  input: unknown,
  currentAction: PreparedAction | null,
): PreviewDecision {
  const parsed = previewCandidateSchema.safeParse(input);
  if (!parsed.success) {
    return { status: 'rejected', error: appError('RESULT_INVALID', { field: 'preview' }) };
  }
  const candidate = parsed.data;

  if (
    currentAction === null ||
    candidate.requestId !== currentAction.requestId ||
    candidate.sessionId !== currentAction.sessionId ||
    candidate.formRevision !== currentAction.formRevision
  ) {
    return { status: 'ignored' };
  }

  if (candidate.text.trim().length === 0) {
    return { status: 'rejected', error: appError('RESULT_INVALID', { field: 'preview' }) };
  }
  const { refinement } = currentAction;
  const replaced =
    refinement?.part === undefined ? null : replacePart(refinement.previous, refinement.part, candidate.text);
  const text = replaced?.text ?? candidate.text;
  if (text.length > ACTION_LIMITS.maxPreviewLength) {
    return {
      status: 'rejected',
      error: appError('RESULT_INVALID', {
        field: 'preview',
        details: { limit: ACTION_LIMITS.maxPreviewLength, length: text.length },
      }),
    };
  }
  return { status: 'accepted', candidate: { ...candidate, text }, part: replaced?.part ?? null };
}
