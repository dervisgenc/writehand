import { DEFAULT_CONTEXT_SELECTION, type MessageSnapshot, type ThreadRef } from '@writehand/contracts';
import { buildContext, describeContext, type BuildContextInput, type HistoryEntry } from '@writehand/core';
import { describe, expect, it } from 'vitest';

import {
  body,
  meetingThread,
  message,
  quote,
  scopeB,
  signature,
  thread,
  threadA,
  threadB,
} from '../../fixtures/synthetic-mail/threads';
import { sequentialIds, testDependencies } from '../test-dependencies';

function input(overrides: Partial<BuildContextInput> = {}): BuildContextInput {
  return {
    expectedThread: threadA,
    snapshot: meetingThread(),
    selection: DEFAULT_CONTEXT_SELECTION,
    includedBlocks: [],
    ...overrides,
  };
}

describe('buildContext', () => {
  it('rejects a snapshot from another account or conversation', () => {
    const snapshot = { ...meetingThread(), ref: { ...threadA, scope: scopeB } };
    const result = buildContext(input({ snapshot }), testDependencies());

    expect(result).toEqual({ ok: false, error: expect.objectContaining({ code: 'THREAD_CHANGED' }) });
  });

  it('removes certain signatures and proven duplicate quotes while keeping the body', () => {
    const result = buildContext(input(), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.text)).toEqual([
      'Merhaba Ayşe,\n\nPerşembe 14:00 toplantısını teyit edebilir misin?',
      'Hi Mehmet,\n\nThursday works for me. Can we also review the 1.250,00 TL invoice?',
      'Tamam, faturayı da gündeme ekledim. 😊',
    ]);
    expect(result.value.omissions).toEqual(
      expect.arrayContaining([
        { messageKey: 'm1', blockIndex: 1, reason: 'signature' },
        { messageKey: 'm2', blockIndex: 1, reason: 'signature' },
        { messageKey: 'm2', blockIndex: 2, reason: 'duplicate-quote' },
        { messageKey: 'm3', blockIndex: 1, reason: 'duplicate-quote' },
      ]),
    );
    expect(result.value.ordering).toBe('sent-at');
    expect(result.value.activeMessageKey).toBe('m3');
  });

  it('keeps a quote that carries content missing from the context', () => {
    const snapshot = thread([
      message('m1', 0, [body('İlk mesaj')]),
      message('m2', 1, [
        body('Cevap'),
        quote('From: X\n\nİlk mesaj\n\nFrom: Y\n\nHiç okunmamış eski bir mesaj'),
      ]),
    ]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages[1]?.text).toContain('Hiç okunmamış eski bir mesaj');
    expect(result.value.omissions.some((o) => o.reason === 'duplicate-quote')).toBe(false);
  });

  it('does not remove an uncertain signature or quote', () => {
    const snapshot = thread([
      message('m1', 0, [body('Merhaba'), signature('Teşekkürler', 'uncertain')]),
      message('m2', 1, [body('Selam'), quote('From: A\n\nMerhaba', 'uncertain')]),
    ]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.text)).toEqual([
      'Merhaba\n\nTeşekkürler',
      'Selam\n\nFrom: A\n\nMerhaba',
    ]);
    expect(result.value.omissions).toEqual([]);
  });

  it('keeps a block the user included back in the context', () => {
    const result = buildContext(
      input({ includedBlocks: [{ messageKey: 'm1', blockIndex: 1 }] }),
      testDependencies(),
    );
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages[0]?.text).toContain('Saygılarımla,\nMehmet Demir');
  });

  it('takes a single message when the same message ID was read twice', () => {
    const repeated = message('m1', 0, [body('Merhaba')]);
    const snapshot = thread([repeated, { ...repeated, displayOrder: 1 }]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages).toHaveLength(1);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'duplicate-message' });
  });

  it('keeps two distinct real messages with the same content', () => {
    const snapshot = thread([message('m1', 0, [body('Tamam')]), message('m2', 1, [body('Tamam')])]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m1', 'm2']);
  });

  it('invents no date when one is missing and uses the display order', () => {
    const snapshot = thread([
      message('m2', 1, [body('İkinci')], { sentAt: '2026-10-11T09:00:00.000Z' }),
      message('m1', 0, [body('Birinci')], { sentAt: null, sentAtText: 'Dün' }),
    ]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.ordering).toBe('display-order');
    expect(result.value.messages.map((m) => [m.messageKey, m.sentAt, m.sentAtText])).toEqual([
      ['m1', null, 'Dün'],
      ['m2', '2026-10-11T09:00:00.000Z', null],
    ]);
  });

  it('keeps the active message and reports older ones when automatic selection exceeds the limit', () => {
    const snapshot = thread(
      [
        message('m1', 0, [body('a'.repeat(40))]),
        message('m2', 1, [body('b'.repeat(40))]),
        message('m3', 2, [body('c'.repeat(40))]),
      ],
      { activeMessageKey: 'm3' },
    );
    const policy = { version: 1, maxMessages: 20, maxTotalLength: 90, maxMessageLength: 90 };
    const result = buildContext(input({ snapshot, policy }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m2', 'm3']);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'size-limit' });
  });

  it('takes the most recent history at the message count limit', () => {
    const messages = Array.from({ length: 5 }, (_, i) => message(`m${i}`, i, [body(`Mesaj ${i}`)]));
    const policy = { version: 1, maxMessages: 2, maxTotalLength: 60_000, maxMessageLength: 40_000 };
    const result = buildContext(input({ snapshot: thread(messages), policy }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m3', 'm4']);
    expect(result.value.omissions.filter((o) => o.reason === 'message-limit')).toHaveLength(3);
  });

  it('shortens a message that does not fit on its own, keeping its beginning, and says so', () => {
    const newest = Array.from({ length: 20 }, (_, i) => `Satır ${i} ${'x'.repeat(10)}`).join('\n');
    const snapshot = thread([message('m1', 0, [body(newest)])]);
    const policy = { version: 1, maxMessages: 20, maxTotalLength: 120, maxMessageLength: 100 };
    const result = buildContext(input({ snapshot, policy }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    const [shortened] = result.value.messages;
    expect(shortened!.text.length).toBeLessThanOrEqual(100);
    expect(shortened!.text.startsWith('Satır 0 ')).toBe(true);
    // Cut at a line break, and marked.
    expect(shortened!.text).toMatch(/\n\[…\]$/u);
    expect(newest.startsWith(shortened!.text.replace(/\n\n\[…\]$/u, ''))).toBe(true);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'shortened' });
    expect(describeContext(result.value)).toContainEqual({ kind: 'shortened', count: 1 });
  });

  it('never fails on a long conversation: the reply target is shortened and the messages that fit are taken', () => {
    const snapshot = thread(
      [
        message('m1', 0, [body('Kısa ve eski mesaj, hâlâ sığıyor.')]),
        message('m2', 1, [body('b'.repeat(200))]),
        message('m3', 2, [body('c'.repeat(500))]),
      ],
      { activeMessageKey: 'm3' },
    );
    const policy = { version: 1, maxMessages: 20, maxTotalLength: 300, maxMessageLength: 250 };
    const result = buildContext(input({ snapshot, policy }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    // m2 does not fit next to the shortened reply target, but the shorter m1 still does.
    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m1', 'm3']);
    expect(result.value.activeMessageKey).toBe('m3');
    expect(result.value.omissions).toEqual(
      expect.arrayContaining([
        { messageKey: 'm2', reason: 'size-limit' },
        { messageKey: 'm3', reason: 'shortened' },
      ]),
    );
  });

  it('does not add an older message again when a newer one already quotes it in its text', () => {
    const first = 'Merhaba,\n\nSunucu sabahtan beri yanıt vermiyor. Raporlara erişemiyoruz.';
    const second = 'Merhaba,\n\nSorunu inceliyoruz, öğleden sonra bilgi vereceğiz.';
    // A reply chain quoted as plain text, which no connector recognizes as a quote.
    const chain = (own: string, ...older: string[]) =>
      [own, ...older.map((text) => `From: Destek\nSent: Salı\n\n${text}`)].join('\n\n');
    const snapshot = thread(
      [
        message('m1', 0, [body(first)]),
        message('m2', 1, [body(chain(second, first))]),
        message('m3', 2, [body(chain('Teşekkürler, bekliyoruz.', second, first))]),
        message('m4', 3, [body('Tamam.')]),
      ],
      { activeMessageKey: 'm3' },
    );
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    // The reply target carries the chain; a newer short message is kept as it is.
    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m3', 'm4']);
    expect(result.value.messages[0]!.text).toContain('Sunucu sabahtan beri yanıt vermiyor.');
    expect(result.value.omissions).toEqual(
      expect.arrayContaining([
        { messageKey: 'm1', reason: 'quoted-elsewhere' },
        { messageKey: 'm2', reason: 'quoted-elsewhere' },
      ]),
    );
    expect(describeContext(result.value)).toContainEqual({ kind: 'already-quoted', count: 2 });
  });

  it('does not send a message twice when a recognized quote is kept for a message that is left out', () => {
    const first = 'Sunucu sabahtan beri yanıt vermiyor, raporlara erişemiyoruz.';
    const second = 'Sorunu inceliyoruz, öğleden sonra bilgi vereceğiz.';
    // Each reply quotes the previous message whole, with its own quote, as Outlook does.
    const snapshot = thread(
      [
        message('m1', 0, [body(first)], { sentAt: '2026-12-09T08:00:00.000Z' }),
        message('m2', 1, [body(second), quote(`From: Biz\n${first}`)], {
          sentAt: '2026-12-09T09:00:00.000Z',
        }),
        message('m3', 2, [body('Teşekkürler.'), quote(`From: Destek\n${second}\nFrom: Biz\n${first}`)], {
          sentAt: '2026-12-09T10:00:00.000Z',
        }),
      ],
      { activeMessageKey: 'm3' },
    );
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    // Every message fits: the quotes are dropped and each message stays on its own.
    expect(result.value.messages.map((m) => m.text)).toEqual([first, second, 'Teşekkürler.']);

    // Without m2, the reply target's quote stays; m1, which it carries, is not added again.
    const narrowed = buildContext(
      input({ snapshot, selection: { included: [], excluded: ['m2'] } }),
      testDependencies(),
    );
    if (!narrowed.ok) throw new Error('unexpected error');
    expect(narrowed.value.messages.map((m) => m.messageKey)).toEqual(['m3']);
    expect(narrowed.value.messages[0]!.text).toContain(first);
    expect(narrowed.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'quoted-elsewhere' });
  });

  it('sends each long paragraph once and keeps short greetings', () => {
    const issue = 'Sunucu sabahtan beri yanıt vermiyor ve ekip raporlara erişemiyor.';
    const disclaimer = 'Bu e-posta ve ekleri yalnızca alıcısına yöneliktir; yetkisiz kullanımı yasaktır.';
    const snapshot = thread(
      [
        message('m1', 0, [body(`Merhaba,\n\n${issue}\n\n${disclaimer}`)]),
        // A reply that repeats the issue in its own words, plus the same disclaimer.
        message('m2', 1, [body(`Merhaba,\n\nİnceliyoruz.\n\n${issue}\n\n${disclaimer}`)]),
      ],
      { activeMessageKey: 'm2' },
    );
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    // The reply target keeps everything; the older message adds only a greeting that is there
    // too, so it is left out.
    expect(result.value.messages.map((m) => [m.messageKey, m.text])).toEqual([
      ['m2', `Merhaba,\n\nİnceliyoruz.\n\n${issue}\n\n${disclaimer}`],
    ]);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'quoted-elsewhere' });

    // A short new sentence is kept too: it is not taken for a greeting.
    const withNews = thread(
      [
        message('m1', 0, [body(`Merhaba,\n\n${issue}\n\nYarın sabah ofiste olacağız.\n\n${disclaimer}`)]),
        message('m2', 1, [body(`Merhaba,\n\nİnceliyoruz.\n\n${issue}\n\n${disclaimer}`)]),
      ],
      { activeMessageKey: 'm2' },
    );
    const partial = buildContext(input({ snapshot: withNews }), testDependencies());
    if (!partial.ok) throw new Error('unexpected error');
    expect(partial.value.messages[0]!.text).toBe('Merhaba,\n\nYarın sabah ofiste olacağız.');
    expect(partial.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'repeated-text' });
    expect(describeContext(partial.value)).toContainEqual({ kind: 'repeated-text', count: 1 });
  });

  it('leaves out a notice that opens several messages, everywhere, and a repeat inside a quoted chain', () => {
    const banner =
      'DİKKAT: Bu e-posta kuruluş dışından geldi. Göndereni tanımıyorsanız bağlantılara tıklamayın.';
    const snapshot = thread(
      [
        message('m1', 0, [body(`${banner}\n\nSunucuyu yeniden başlattık, kontrol eder misiniz?`)]),
        message('m2', 1, [body('Kontrol ettik, raporlar hâlâ açılmıyor.')]),
        message('m3', 2, [
          body(`${banner}\n\nLoglara bakıyoruz.\n\nFrom: Destek\n\n${banner}\n\nEski bir not.`),
        ]),
      ],
      { activeMessageKey: 'm3' },
    );
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    const texts = result.value.messages.map((m) => m.text);
    expect(texts.join('\n')).not.toContain('DİKKAT');
    expect(texts).toEqual([
      'Sunucuyu yeniden başlattık, kontrol eder misiniz?',
      'Kontrol ettik, raporlar hâlâ açılmıyor.',
      'Loglara bakıyoruz.\n\nFrom: Destek\n\nEski bir not.',
    ]);
  });

  it('does not take two copies of the same short message for a notice', () => {
    const notice = 'Toplantı perşembe saat 14:00 olarak güncellendi, lütfen takviminizi kontrol edin.';
    const snapshot = thread([message('m1', 0, [body(notice)]), message('m2', 1, [body(notice)])], {
      activeMessageKey: 'm2',
    });
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.text)).toEqual([notice]);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'quoted-elsewhere' });
  });

  it('keeps an older message whose quote was cut off when the newer one was shortened', () => {
    const older = 'Eski mesajın tamamı burada, kırk karakterden uzun bir metin.';
    const snapshot = thread(
      [
        message('m1', 0, [body(older)]),
        message('m2', 1, [body(`${'Yeni metin. '.repeat(12)}\n\nFrom: Destek\n\n${older}`)]),
      ],
      { activeMessageKey: 'm2' },
    );
    const policy = { version: 1, maxMessages: 20, maxTotalLength: 400, maxMessageLength: 150 };
    const result = buildContext(input({ snapshot, policy }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m1', 'm2']);
    expect(result.value.messages[0]!.text).toBe(older);
  });

  it('returns an error instead of narrowing when context the user explicitly added from other conversations exceeds the limit', () => {
    const snapshot = thread([message('m1', 0, [body('kısa')])]);
    const history = [
      historyEntry(message('o1', 0, [body('a'.repeat(40))]), threadB, 'Başka konu', 0),
      historyEntry(message('o2', 0, [body('b'.repeat(40))]), threadB, 'Başka konu', 1),
    ];
    const policy = { version: 1, maxMessages: 20, maxTotalLength: 60, maxMessageLength: 60 };
    const result = buildContext(
      input({ snapshot, history, policy, selection: { included: ['o1', 'o2'], excluded: [] } }),
      testDependencies(),
    );

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CONTEXT_TOO_LARGE' }),
    });
  });

  it('records a manually excluded message with its reason', () => {
    const result = buildContext(input({ selection: { included: [], excluded: ['m1'] } }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages.map((m) => m.messageKey)).toEqual(['m2', 'm3']);
    expect(result.value.omissions).toContainEqual({ messageKey: 'm1', reason: 'user-excluded' });
    // m1 is not in the context, so the quote of m1 in m2 no longer counts as a duplicate.
    expect(result.value.messages[0]?.text).toContain('Perşembe 14:00');
  });

  it('produces the same content from the same input, apart from ID and time', () => {
    const first = buildContext(input(), { clock: { now: () => 't1' }, ids: sequentialIds('a') });
    const second = buildContext(input(), { clock: { now: () => 't2' }, ids: sequentialIds('b') });
    if (!first.ok || !second.ok) throw new Error('unexpected error');

    const { contextId: _a, createdAt: _b, ...firstContent } = first.value;
    const { contextId: _c, createdAt: _d, ...secondContent } = second.value;
    expect(firstContent).toEqual(secondContent);
    expect(first.value.contextId).not.toBe(second.value.contextId);
  });

  it('produces an immutable context that shares no references with the source snapshot', () => {
    const snapshot = meetingThread();
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(Object.isFrozen(result.value)).toBe(true);
    expect(Object.isFrozen(result.value.messages[0])).toBe(true);
    expect(result.value.coverage).not.toBe(snapshot.coverage);
  });

  it('normalizes line breaks and trailing whitespace without touching numbers', () => {
    const snapshot = thread([
      message('m1', 0, [body('Tutar: 1.250,00 TL   \r\n\r\n\r\nTarih: 12.10.2026\t')]),
    ]);
    const result = buildContext(input({ snapshot }), testDependencies());
    if (!result.ok) throw new Error('unexpected error');

    expect(result.value.messages[0]?.text).toBe('Tutar: 1.250,00 TL\n\nTarih: 12.10.2026');
  });

  describe('messages read during the session', () => {
    const current = () => thread([message('cur', 0, [body('Güncel mesaj')])], { subject: 'RE: Teklif' });

    it('includes messages read from the same conversation or subject by default', () => {
      const history = [
        historyEntry(message('old', 0, [body('Aynı konuşmadan eski mesaj')]), threadA, 'Teklif', 0),
        historyEntry(message('same-subject', 0, [body('Aynı konu')]), threadB, 'FW: RE: Teklif', 1),
      ];
      const result = buildContext(input({ snapshot: current(), history }), testDependencies());
      if (!result.ok) throw new Error('unexpected error');

      // Order: messages from the history first (in read order), then the open message.
      expect(result.value.messages.map((m) => [m.messageKey, m.conversation])).toEqual([
        ['old', 'current'],
        ['same-subject', 'current'],
        ['cur', 'current'],
      ]);
      expect(result.value.activeMessageKey).toBe('cur');
    });

    it('leaves out a message read from another subject by default, and includes it as "other" when the user adds it', () => {
      const history = [historyEntry(message('other', 0, [body('Alakasız')]), threadB, 'Fatura', 0)];

      const byDefault = buildContext(input({ snapshot: current(), history }), testDependencies());
      const added = buildContext(
        input({ snapshot: current(), history, selection: { included: ['other'], excluded: [] } }),
        testDependencies(),
      );
      if (!byDefault.ok || !added.ok) throw new Error('unexpected error');

      expect(byDefault.value.messages.map((m) => m.messageKey)).toEqual(['cur']);
      expect(added.value.messages.map((m) => [m.messageKey, m.conversation, m.subject])).toEqual([
        ['other', 'other', 'Fatura'],
        ['cur', 'current', 'RE: Teklif'],
      ]);
    });

    it("never lets another account's message into the context", () => {
      const foreign: ThreadRef = { ...threadA, scope: scopeB };
      const history = [historyEntry(message('foreign', 0, [body('Başka hesap')]), foreign, 'RE: Teklif', 0)];
      const result = buildContext(
        input({ snapshot: current(), history, selection: { included: ['foreign'], excluded: [] } }),
        testDependencies(),
      );
      if (!result.ok) throw new Error('unexpected error');

      expect(result.value.messages.map((m) => m.messageKey)).toEqual(['cur']);
    });

    it('uses the current read when a message is both in the history and the current read, keeping its position', () => {
      const history = [
        historyEntry(message('cur', 0, [body('Eski okuma')]), threadA, 'Teklif', 0),
        historyEntry(message('later', 0, [body('Sonra okunan')]), threadA, 'Teklif', 1),
      ];
      const result = buildContext(input({ snapshot: current(), history }), testDependencies());
      if (!result.ok) throw new Error('unexpected error');

      expect(result.value.messages.map((m) => [m.messageKey, m.text])).toEqual([
        ['cur', 'Güncel mesaj'],
        ['later', 'Sonra okunan'],
      ]);
    });
  });

  it('uses and marks the text the user edited in place of the original', () => {
    const result = buildContext(
      input({ edits: [{ messageKey: 'm2', text: '  Yalnızca fatura sorusu.  ' }] }),
      testDependencies(),
    );
    if (!result.ok) throw new Error('unexpected error');

    const edited = result.value.messages.find((m) => m.messageKey === 'm2');
    expect(edited).toMatchObject({ text: 'Yalnızca fatura sorusu.', edited: true });
    expect(result.value.messages.filter((m) => m.edited)).toHaveLength(1);
    // No signature/quote removals are recorded for the blocks of an edited message.
    expect(result.value.omissions.some((o) => o.messageKey === 'm2' && o.blockIndex !== undefined)).toBe(
      false,
    );
  });

  it('builds no context when all messages are excluded', () => {
    const result = buildContext(
      input({ selection: { included: [], excluded: ['m1', 'm2', 'm3'] } }),
      testDependencies(),
    );

    expect(result).toEqual({ ok: false, error: expect.objectContaining({ code: 'CONTEXT_REQUIRED' }) });
  });
});

function historyEntry(
  entryMessage: MessageSnapshot,
  threadRef: ThreadRef,
  subject: string | null,
  order: number,
): HistoryEntry {
  return { threadRef, subject, message: entryMessage, order };
}
