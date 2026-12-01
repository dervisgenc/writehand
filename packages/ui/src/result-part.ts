import type { TextPart } from '@writehand/contracts';
import { computed, shallowRef, watch } from 'vue';

import type { PreviewView } from './view-model';

/**
 * The part of the result the user selected to change on its own. A new result selects the part
 * a change just rewrote, so it can be changed again, or nothing; editing the result clears it
 * until the user selects again.
 */
export function useResultPart(preview: () => PreviewView | null) {
  const part = shallowRef<TextPart | null>(null);

  watch([() => preview()?.text, () => preview()?.changedPart], ([, changed]) => {
    part.value = changed ?? null;
  });

  /** The selected text, for showing which part a change applies to. */
  const text = computed(() => {
    const current = preview();
    return current === null || part.value === null
      ? null
      : current.text.slice(part.value.start, part.value.end);
  });

  return {
    part,
    text,
    select(next: TextPart | null): void {
      part.value = next;
    },
    clear(): void {
      part.value = null;
    },
  };
}
