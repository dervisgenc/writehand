import {
  aiPreferencesFrom,
  appError,
  DEFAULT_SETTINGS,
  err,
  PROTOCOL_VERSION,
  type AiInput,
  type PreparedAction,
  type RuntimeRequest,
} from '@writehand/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAiHandlers } from '../../../apps/browser-extension/src/platform/ai-background';
import { createAiSenderPolicy } from '../../../apps/browser-extension/src/platform/ai-sender-policy';
import { createConnectedProcessor } from '../../../apps/browser-extension/src/platform/connected-processor';
import {
  createNativeClient,
  type NativePort,
} from '../../../apps/browser-extension/src/platform/native-client';
import { createRequest } from '../../../apps/browser-extension/src/platform/runtime-messaging';
import { createTestConnection } from './fake-ai';

afterEach(() => vi.useRealTimers());

const action: PreparedAction = {
  requestId: 'action',
  sessionId: 'session',
  formRevision: 4,
  operation: 'revise',
  source: { origin: 'draft', text: 'Fix me' },
  instruction: '',
  targetLanguage: null,
  tone: 'neutral',
  toneChosen: false,
  context: null,
  target: null,
  refinement: null,
  createdAt: '2026-10-15T00:00:00Z',
};

describe('AI message boundaries', () => {
  it('keeps account and helper management to extension pages and generation to them and the mailbox', () => {
    const policy = createAiSenderPolicy({
      extensionId: 'ours',
      isOwnPage: (sender) => sender.id === 'ours' && sender.url === 'chrome-extension://ours/options.html',
      isMailUrl: (url) => url.startsWith('https://outlook.live.com/'),
    });
    const mail = { id: 'ours', tab: { id: 1 }, url: 'https://outlook.live.com/mail/' };
    expect(policy(mail, 'AI_GENERATE')).toBe(true);
    expect(policy(mail, 'AI_SUMMARY')).toBe(true);
    expect(policy(mail, 'OPEN_OPTIONS')).toBe(true);
    expect(policy(mail, 'AI_STATUS')).toBe(false);
    expect(policy(mail, 'AI_COMMAND')).toBe(false);
    for (const type of ['HOST_INFO', 'HOST_UPDATE_CHECK', 'HOST_UPDATE'] as const)
      expect(policy(mail, type)).toBe(false);
    expect(policy({ ...mail, id: 'other' }, 'AI_GENERATE')).toBe(false);
    expect(policy({ ...mail, url: 'https://evil.test/' }, 'AI_GENERATE')).toBe(false);
    const options = { id: 'ours', tab: { id: 2 }, url: 'chrome-extension://ours/options.html' };
    expect(policy(options, 'AI_COMMAND')).toBe(true);
    expect(policy(options, 'HOST_INFO')).toBe(true);
    expect(policy(options, 'HOST_UPDATE')).toBe(true);
    // The welcome wizard tries a sample revision from its own page.
    expect(policy(options, 'AI_GENERATE')).toBe(true);
  });

  it('restricts cancellation to the tab that started a generation', async () => {
    const { connection, helper, providers } = createTestConnection();
    await connection.command({ action: 'save-api-key', provider: 'groq', apiKey: 'good-groq-key-0123' });
    providers.groq.generate.mockImplementationOnce(
      (_input, _model, _key, signal) =>
        new Promise((resolve) =>
          signal.addEventListener('abort', () => resolve(err(appError('READ_CANCELLED')))),
        ),
    );
    const handlers = createAiHandlers({ connection, helper: helper.client, openOptions: vi.fn() });
    const owner = { tab: { id: 1 }, url: 'https://outlook.live.com/mail/' };
    const generationId = crypto.randomUUID();
    const result = handlers.AI_GENERATE!(
      {
        generationId,
        input: {
          operation: 'revise',
          source: 'text',
          instruction: '',
          tone: 'neutral',
          targetLanguage: null,
          standingInstructions: '',
          format: 'rich',
          refinement: null,
          messages: [],
        },
      },
      owner,
    );
    await vi.waitFor(() => expect(providers.groq.generate).toHaveBeenCalled());
    expect(await handlers.AI_CANCEL!({ generationId }, { ...owner, tab: { id: 2 } })).toEqual({
      ok: true,
      value: { cancelled: false },
    });
    expect(await handlers.AI_CANCEL!({ generationId }, owner)).toEqual({
      ok: true,
      value: { cancelled: true },
    });
    expect(await result).toEqual({ ok: false, error: { code: 'READ_CANCELLED' } });
  });

  it('answers status and summary from the connection and helper app requests from the helper app', async () => {
    const { connection, helper } = createTestConnection();
    const handlers = createAiHandlers({ connection, helper: helper.client, openOptions: vi.fn() });
    const sender = { id: 'ours', url: 'chrome-extension://ours/options.html' };
    expect(await handlers.AI_SUMMARY!({}, sender)).toEqual({
      ok: true,
      value: { mode: 'api-key', ready: false, selectedModel: null, provider: 'groq' },
    });
    expect(await handlers.HOST_INFO!({}, sender)).toEqual({
      ok: false,
      error: { code: 'AI_HOST_UNAVAILABLE' },
    });
    // Before any choice, the summary asks the helper app for its method; then the info is forwarded.
    expect(helper.requests.map((request) => request.type)).toEqual(['AI_STATUS', 'HOST_INFO']);
  });

  it('correlates real results with the local action and sends only selected text', async () => {
    const transport = vi.fn<(message: unknown) => Promise<unknown>>().mockImplementation(async (raw) => {
      const request = raw as RuntimeRequest;
      expect(request.type).toBe('AI_GENERATE');
      expect(request.payload).not.toHaveProperty('target');
      expect(request.payload).not.toHaveProperty('sessionId');
      return {
        protocolVersion: PROTOCOL_VERSION,
        requestId: request.requestId,
        ok: true,
        payload: { text: 'Fixed' },
      };
    });
    expect(
      await createConnectedProcessor(transport, async () => aiPreferencesFrom(DEFAULT_SETTINGS)).process(
        action,
        {
          aborted: false,
        },
      ),
    ).toEqual({
      ok: true,
      value: { requestId: 'action', sessionId: 'session', formRevision: 4, text: 'Fixed', sample: false },
    });
  });

  it('adds the standing instructions read at generation time and picks the output format from the target', async () => {
    const inputs: AiInput[] = [];
    const transport = vi.fn<(message: unknown) => Promise<unknown>>().mockImplementation(async (raw) => {
      const request = raw as RuntimeRequest & { payload: { input: AiInput } };
      inputs.push(request.payload.input);
      return {
        protocolVersion: PROTOCOL_VERSION,
        requestId: request.requestId,
        ok: true,
        payload: { text: 'x' },
      };
    });
    let instructions = 'Kurumsal yaz.';
    const processor = createConnectedProcessor(transport, async () =>
      aiPreferencesFrom({ ...DEFAULT_SETTINGS, writingInstructions: instructions }),
    );
    const composerRef = {
      scope: { providerId: 'p', accountScopeId: 'a', documentInstanceId: 'd' },
      composerKey: 'c',
      threadKey: null,
    };

    await processor.process(
      { ...action, target: { mode: 'replace-body', composerRef, expectedRevision: 1 } },
      { aborted: false },
    );
    instructions = 'Kısa yaz.';
    await processor.process(
      {
        ...action,
        target: { mode: 'replace-selection', composerRef, expectedRevision: 1, selectionId: 's' },
      },
      { aborted: false },
    );

    expect(inputs.map((input) => [input.standingInstructions, input.format])).toEqual([
      ['Kurumsal yaz.', 'rich'],
      ['Kısa yaz.', 'plain'],
    ]);
  });

  it('cancels requests on conversation changes and drops late results', async () => {
    vi.useFakeTimers();
    const abort = new AbortController();
    let finish!: () => void;
    const transport = vi.fn<(raw: unknown) => Promise<unknown>>().mockImplementation((raw) => {
      const request = raw as RuntimeRequest;
      if (request.type === 'AI_CANCEL')
        return Promise.resolve({
          protocolVersion: PROTOCOL_VERSION,
          requestId: request.requestId,
          ok: true,
          payload: { cancelled: true },
        });
      return new Promise((resolve) => {
        finish = () =>
          resolve({
            protocolVersion: PROTOCOL_VERSION,
            requestId: request.requestId,
            ok: true,
            payload: { text: 'Late result' },
          });
      });
    });
    const pending = createConnectedProcessor(transport, async () =>
      aiPreferencesFrom(DEFAULT_SETTINGS),
    ).process(action, abort.signal);
    abort.abort();
    await vi.advanceTimersByTimeAsync(50);
    finish();
    expect(await pending).toEqual({ ok: false, error: { code: 'READ_CANCELLED' } });
    expect(transport.mock.calls.map(([raw]) => (raw as RuntimeRequest).type)).toEqual([
      'AI_GENERATE',
      'AI_CANCEL',
    ]);
  });
});

describe('Native client', () => {
  function port() {
    let receive!: (message: unknown) => void;
    let disconnect!: () => void;
    const native: NativePort = {
      postMessage: vi.fn(),
      disconnect: () => disconnect(),
      onMessage: {
        addListener: (listener) => {
          receive = listener;
        },
      },
      onDisconnect: {
        addListener: (listener) => {
          disconnect = listener;
        },
      },
    };
    return { native, receive: (message: unknown) => receive(message), disconnect: () => disconnect() };
  }
  it('correlates out-of-order responses through one native port', async () => {
    const fake = port();
    const connect = vi.fn(() => fake.native);
    const client = createNativeClient(connect);
    const first = client.send(createRequest('AI_STATUS', {}, 'one'));
    const second = client.send(createRequest('AI_STATUS', {}, 'two'));
    fake.receive({ requestId: 'two', value: 2 });
    fake.receive({ requestId: 'one', value: 1 });
    expect(await first).toEqual({ requestId: 'one', value: 1 });
    expect(await second).toEqual({ requestId: 'two', value: 2 });
    expect(connect).toHaveBeenCalledOnce();
    client.dispose();
  });
  it('fails all pending requests when the host exits and reconnects on the next explicit request', async () => {
    const fake = port();
    const connect = vi.fn(() => fake.native);
    const client = createNativeClient(connect);
    const first = client.send(createRequest('AI_STATUS', {}, 'one'));
    fake.disconnect();
    expect(await first).toMatchObject({ ok: false, error: { code: 'AI_HOST_UNAVAILABLE' } });
    const next = client.send(createRequest('AI_STATUS', {}, 'two'));
    fake.receive({ requestId: 'two' });
    await next;
    expect(connect).toHaveBeenCalledTimes(2);
    client.dispose();
  });
});
