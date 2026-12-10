import { createMailMarkupClassifier, extractTextBlocks, isMailNotice } from '@writehand/mail-dom';
import { describe, expect, it } from 'vitest';

/**
 * Notices mail systems insert into the email HTML (made-up markup in the shape these systems
 * publish). They are not what the sender wrote and stay out of the context.
 */
describe('Notices mail systems insert', () => {
  const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;
  const classify = createMailMarkupClassifier({ quoteStart: ['[id$="divRplyFwdMsg"]'], signature: [] });
  const safetyTip =
    '<table><tr><td></td><td>You don’t often get email from destek@example.com. <a href="https://aka.ms/LearnAboutSenderIdentification">Learn why this is important</a></td></tr></table>';

  it('leaves out the safety tip and a warning tag, in the message and in its quote', () => {
    const body = parse(
      `${safetyTip}<div>Merhaba, sunucu yeniden çalışıyor.</div>` +
        '<div id="x_divRplyFwdMsg">From: Destek</div>' +
        '<div id="x_pfptBannerab12">CAUTION: This email originated from outside of the organization.</div>' +
        '<div>Sunucu yanıt vermiyor.</div>',
    );
    const text = extractTextBlocks(body, { classify })
      .blocks.map((block) => block.text)
      .join('\n');

    expect(text).toContain('Merhaba, sunucu yeniden çalışıyor.');
    expect(text).toContain('Sunucu yanıt vermiyor.');
    expect(text).not.toContain('Learn why this is important');
    expect(text).not.toContain('CAUTION');
  });

  it('keeps an email whose own layout table holds a marker link', () => {
    const layout = parse(
      `<table><tr><td>${'Uzun bir bülten paragrafı. '.repeat(60)}<a href="https://aka.ms/LearnAboutSenderIdentification">bağlantı</a></td></tr></table>`,
    ).querySelector('table')!;
    expect(isMailNotice(layout)).toBe(false);
    // Only the table the link belongs to counts, not a table around it.
    const nested = parse(`<table id="outer"><tr><td>Merhaba${safetyTip}</td></tr></table>`);
    expect(isMailNotice(nested.querySelector('#outer')!)).toBe(false);
  });
});
