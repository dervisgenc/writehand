<script setup lang="ts">
import { partOf, type TextPart } from '@writehand/contracts';
import { isRichDocument, parseEmailMarkdown, renderEmailHtml } from '@writehand/email-format';
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';

import { useUiText } from '../i18n';
import { inputValue } from '../input-value';
import AppIcon from './AppIcon.vue';

/**
 * Result preview. A formatted result (list, table, chart) is shown as it will look in
 * the email, and "Edit source" opens its source; a plain result is edited directly.
 * HTML is generated only from the parsed structure and all text is escaped.
 *
 * The part of the result the user selects is reported as a position in `text`, so that a change
 * can be asked for that part alone. In the formatted view a selection counts only when its text
 * appears once in the result; the source and a plain result report the exact selection.
 */
const props = defineProps<{
  text: string;
  id?: string;
  label: string;
  disabled: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Shorter in the card, taller in the panel. */
  size: 'card' | 'panel';
  /** The selected part; a new one (the text a change just wrote) is selected in the editor. */
  part?: TextPart | null;
}>();
const emit = defineEmits<{ change: [text: string]; 'part-change': [part: TextPart | null] }>();

const ui = useUiText();
const editing = ref(false);
const editor = useTemplateRef<HTMLTextAreaElement>('editor');
const document = computed(() => parseEmailMarkdown(props.text));
const rich = computed(() => isRichDocument(document.value));
const html = computed(() => renderEmailHtml(document.value, { locale: ui.value.locale }));

// A new result switches back to the formatted view.
watch(rich, (value) => {
  if (!value) editing.value = false;
});

async function edit(): Promise<void> {
  editing.value = true;
  await nextTick();
  editor.value?.focus({ preventScroll: true });
}

/** Links in the preview never navigate the page (Outlook) away. */
function blockNavigation(event: MouseEvent): void {
  if ((event.target as Element | null)?.closest('a') !== null) event.preventDefault();
}

function reportEditorSelection(): void {
  const field = editor.value;
  if (field !== null) emit('part-change', partOf(props.text, field.selectionStart, field.selectionEnd));
}

/**
 * The selection in the formatted view. Chromium keeps a shadow root's selection on the root;
 * Firefox, and a page without a shadow root, on the document.
 */
function selectedTextIn(element: HTMLElement): string {
  const root = element.getRootNode() as Node & { getSelection?: () => Selection | null };
  const selection = root.getSelection?.() ?? element.ownerDocument.getSelection();
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return '';
  return element.contains(selection.getRangeAt(0).commonAncestorContainer) ? selection.toString() : '';
}

/** Where a text selected in the formatted view is in the result, when it appears there once. */
function reportFormattedSelection(event: Event): void {
  const selected = selectedTextIn(event.currentTarget as HTMLElement).trim();
  const at = selected === '' ? -1 : props.text.indexOf(selected);
  const unique = at !== -1 && props.text.indexOf(selected, at + 1) === -1;
  emit('part-change', unique ? partOf(props.text, at, at + selected.length) : null);
}

/** A part chosen outside the editor (the text a change just wrote) is shown selected there. */
watch(
  () => props.part,
  async (part) => {
    await nextTick();
    const field = editor.value;
    if (field === null) return;
    if (part == null) {
      field.setSelectionRange(field.selectionEnd, field.selectionEnd);
    } else if (field.selectionStart !== part.start || field.selectionEnd !== part.end) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(part.start, part.end);
    }
  },
);
</script>

<template>
  <div class="ew-rich-preview" :data-size="size">
    <template v-if="rich && !editing">
      <!-- HTML is generated from the parsed structure; all text is escaped. -->
      <!-- eslint-disable vue/no-v-html -->
      <div
        :id="id"
        class="ew-rich-preview__paper"
        role="document"
        :aria-label="label"
        tabindex="0"
        @click="blockNavigation"
        @mouseup="reportFormattedSelection"
        @keyup="reportFormattedSelection"
        v-html="html"
      />
      <!-- eslint-enable vue/no-v-html -->
      <button
        type="button"
        class="ew-btn ew-btn--subtle ew-btn--small ew-rich-preview__toggle"
        :disabled="disabled"
        @click="edit"
      >
        <AppIcon name="edit" :size="14" />
        {{ ui.preview.editSource }}
      </button>
    </template>
    <template v-else>
      <textarea
        :id="id"
        ref="editor"
        class="ew-textarea ew-rich-preview__source"
        dir="auto"
        :aria-label="label"
        :value="text"
        :disabled="disabled"
        :aria-invalid="invalid"
        :aria-describedby="describedBy"
        @input="emit('change', inputValue($event))"
        @select="reportEditorSelection"
        @mouseup="reportEditorSelection"
        @keyup="reportEditorSelection"
      />
      <button
        v-if="rich"
        type="button"
        class="ew-btn ew-btn--subtle ew-btn--small ew-rich-preview__toggle"
        @click="editing = false"
      >
        <AppIcon name="check" :size="14" />
        {{ ui.preview.showFormatted }}
      </button>
    </template>
  </div>
</template>
