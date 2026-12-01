import type { ApplyRequest, TextStyle } from '@writehand/contracts';
import { clipboardContent, withRichContent } from '@writehand/session';
import { describe, expect, it } from 'vitest';

import { scopeA } from '../../fixtures/synthetic-mail/threads';

const composerRef = { scope: scopeA, composerKey: 'c1', threadKey: 'thread-a' };
const body = (text: string): ApplyRequest => ({
  applyOperationId: 'a',
  target: { mode: 'replace-body', composerRef, expectedRevision: 1 },
  text,
});
const arial: TextStyle = { font: 'arial', size: 11 };
const arialSpan = '<span style="font-family:Arial, Helvetica, sans-serif;font-size:11pt">';

describe('Rich content preparation', () => {
  it('leaves text bound for an in-sentence selection unchanged', () => {
    const request: ApplyRequest = {
      applyOperationId: 'a',
      target: { mode: 'replace-selection', composerRef, expectedRevision: 1, selectionId: 's' },
      text: '**salon**',
    };
    expect(withRichContent(request, null)).toBe(request);
    // It keeps the formatting of the sentence around it, whatever the text style.
    expect(withRichContent(request, arial)).toBe(request);
  });

  it('produces no HTML for unformatted text without a text style and only cleans up the plain text', () => {
    expect(withRichContent(body('Merhaba,\n\nTeşekkürler.'), null)).toEqual(body('Merhaba,\n\nTeşekkürler.'));
  });

  it('writes unformatted text as HTML in the text style, so it does not take on the formatting around it', () => {
    expect(withRichContent(body('Merhaba,\n\nTeşekkürler.'), arial)).toEqual({
      ...body('Merhaba,\n\nTeşekkürler.'),
      rich: {
        html: `<div>${arialSpan}Merhaba,</span></div><div><br></div><div>${arialSpan}Teşekkürler.</span></div>`,
        visibleText: 'Merhaba,\nTeşekkürler.',
      },
    });
  });

  it('produces HTML, plain text and verification text for tables and bold text', () => {
    const request = withRichContent(body('**Özet**\n\n| Ürün | Fiyat |\n| --- | --- |\n| A | 10 |'), null);
    expect(request.text).toBe('Özet\n\nÜrün | Fiyat\nA | 10');
    expect(request.rich?.html).toContain('<b>Özet</b>');
    expect(request.rich?.html).toContain('<table');
    expect(request.rich?.visibleText).toBe('Özet\nÜrün | Fiyat\nA | 10');
  });

  it('also provides HTML for formatted content when copying', () => {
    expect(clipboardContent('- bir\n- iki', null)).toEqual({
      text: '- bir\n- iki',
      html: '<ul style="margin-top:0;margin-bottom:0"><li>bir</li><li>iki</li></ul>',
    });
    expect(clipboardContent('Düz metin', null)).toEqual({ text: 'Düz metin', html: null });
  });

  it('copies text in the text style as HTML, so it is pasted in that font', () => {
    expect(clipboardContent('Düz metin', arial)).toEqual({
      text: 'Düz metin',
      html: `<div>${arialSpan}Düz metin</span></div>`,
    });
  });
});
