import { appError, type AppError, type ApplyTarget } from '@writehand/contracts';

import { effectiveApplyTarget } from '../editing/derive-apply-target';
import { validateApply } from '../editing/validate-apply';
import { validateUndo } from '../editing/validate-undo';
import { isPreviewCurrent, isSessionBusy, type SessionState } from './session-state';

/**
 * Button availability is computed from the state and the validation rules; it is never
 * stored in a separate variable.
 */
export interface SessionCapabilities {
  readonly isBusy: boolean;
  /** The conversation is read and sent as context when it is ready. */
  readonly usesContext: boolean;
  /** Without a ready context nothing is prepared (a reply). */
  readonly requiresContext: boolean;
  readonly prepareBlocker: AppError | null;
  /**
   * The result can be changed. Only a current preview can: once the source or the options
   * change, the preview no longer belongs to the place it would be written to.
   */
  readonly canRefine: boolean;
  readonly applyTarget: ApplyTarget | null;
  readonly applyBlocker: AppError | null;
  readonly canUndo: boolean;
  readonly canCopy: boolean;
  readonly previewIsStale: boolean;
  readonly sourceEdited: boolean;
}

export interface CapabilityOptions {
  /** Is a text processing connection available? The regular build has none at this stage. */
  readonly processingAvailable: boolean;
}

/**
 * A reply cannot be written without the conversation. Revision and translation use it as
 * background when it can be read and otherwise work on the text alone.
 */
function requiresConversationContext(state: SessionState): boolean {
  return state.form.operation === 'reply';
}

export function usesConversationContext(state: SessionState): boolean {
  return requiresConversationContext(state) || state.form.useConversation;
}

function prepareBlocker(state: SessionState, options: CapabilityOptions): AppError | null {
  if (!options.processingAvailable) {
    return appError('PROCESSING_UNAVAILABLE');
  }
  if (usesConversationContext(state)) {
    // A context that is out of date is read again rather than sent.
    if (state.contextStale) {
      return appError('CONTEXT_STALE', { field: 'context' });
    }
    if (state.contextError !== null && requiresConversationContext(state)) {
      return state.contextError;
    }
  }
  return null;
}

export function deriveCapabilities(state: SessionState, options: CapabilityOptions): SessionCapabilities {
  const isBusy = isSessionBusy(state);
  const blocker = isBusy ? null : prepareBlocker(state, options);
  const apply = validateApply(state);
  const { binding } = state;

  return {
    isBusy,
    usesContext: usesConversationContext(state),
    requiresContext: requiresConversationContext(state),
    prepareBlocker: blocker,
    canRefine: !isBusy && blocker === null && isPreviewCurrent(state),
    applyTarget: effectiveApplyTarget(state),
    applyBlocker: apply.ok ? null : apply.error,
    canUndo: !isBusy && validateUndo(state).ok,
    canCopy: state.preview !== null && state.preview.text.trim().length > 0,
    previewIsStale: state.preview !== null && !isPreviewCurrent(state),
    sourceEdited: binding.kind !== 'panel' && binding.loadedText !== state.form.sourceText,
  };
}
