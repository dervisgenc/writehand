import { TEXT_FONT_FACES, type ApplyRequest, type TextStyle } from '@writehand/contracts';
import {
  isRichDocument,
  parseEmailMarkdown,
  renderEmailHtml,
  renderPlainText,
  renderVisibleText,
  type FontStyle,
} from '@writehand/email-format';

/** Content sent to the clipboard or the draft: always plain text, plus HTML when formatted. */
export interface ClipboardContent {
  readonly text: string;
  readonly html: string | null;
}

/** `null` keeps the formatting of the place the text goes to. */
function fontOf(style: TextStyle | null): FontStyle | undefined {
  return style === null ? undefined : { family: TEXT_FONT_FACES[style.font].family, sizePt: style.size };
}

/**
 * The preview text (limited Markdown) in the form copied to the clipboard. With a text style,
 * plain text also gets HTML, so it is pasted in that font.
 */
export function clipboardContent(previewText: string, style: TextStyle | null): ClipboardContent {
  const document = parseEmailMarkdown(previewText);
  return {
    text: renderPlainText(document),
    html:
      isRichDocument(document) || style !== null ? renderEmailHtml(document, { font: fontOf(style) }) : null,
  };
}

/**
 * Prepares the write request for its target. A selection within a sentence is written as-is as
 * plain text and keeps the sentence's formatting. When writing the whole draft, Markdown markers
 * are stripped, and formatted content (lists, tables, charts) or text in the user's text style
 * is supplied as HTML.
 */
export function withRichContent(request: ApplyRequest, style: TextStyle | null): ApplyRequest {
  if (request.target.mode === 'replace-selection') return request;
  const document = parseEmailMarkdown(request.text);
  const text = renderPlainText(document);
  if (!isRichDocument(document) && style === null) return { ...request, text };
  return {
    ...request,
    text,
    rich: {
      html: renderEmailHtml(document, { font: fontOf(style) }),
      visibleText: renderVisibleText(document),
    },
  };
}
