import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MAX_API_URL,
  extractChatIdFromUpdate,
  formatLead,
  MaxApiError,
  maxNotify,
} from '../src/index.js';
import { runCli } from '../src/cli.js';

describe('formatLead', () => {
  it('formats lead fields, UTM parameters, and extra fields', () => {
    const text = formatLead({
      name: 'Ivan Petrov',
      phone: '+7 900 000-00-00',
      email: 'ivan@example.test',
      message: 'Need a quote',
      page: 'https://example.test/pricing',
      utm: { utm_source: 'search', utm_campaign: 'spring' },
      extra: { City: 'Kazan' },
    });
    expect(text).toContain('Новая заявка');
    expect(text).toContain('Имя: Ivan Petrov');
    expect(text).toContain('Телефон: +7 900 000-00-00');
    expect(text).toContain('UTM: utm_source=search, utm_campaign=spring');
    expect(text).toContain('City: Kazan');
  });
});

describe('maxNotify client', () => {
  it('sends POST /messages with raw Authorization header (no Bearer prefix)', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ message: { body: { mid: 'm-123' } } }), { status: 200 });
    }) as typeof globalThis.fetch;

    const client = maxNotify({ token: 'synthetic-bot-key', chatId: -100123, fetch: mockFetch });
    const res = await client.send('Hello MAX', { format: 'markdown' });

    expect(res.message?.body?.mid).toBe('m-123');
    expect(calls[0].url).toBe(`${DEFAULT_MAX_API_URL}/messages?chat_id=-100123`);
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('synthetic-bot-key');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ text: 'Hello MAX', format: 'markdown' });
  });

  it('retries up to 3 times on HTTP 429 with exponential backoff', async () => {
    let attempts = 0;
    const sleeps: number[] = [];
    const mockFetch = (async () => {
      attempts += 1;
      if (attempts < 3) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(JSON.stringify({ message: { body: { mid: 'm-ok' } } }), { status: 200 });
    }) as typeof globalThis.fetch;

    const client = maxNotify({
      token: 'synthetic-bot-key',
      chatId: 42,
      baseBackoffMs: 100,
      fetch: mockFetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    const res = await client.send('Retry test');
    expect(res.message?.body?.mid).toBe('m-ok');
    expect(attempts).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it('throws MaxApiError on 401 and 403 without leaking token', async () => {
    const secretVal = 'synthetic-secret-value-999';
    const mock401 = (async () => new Response(`bad auth ${secretVal}`, { status: 401 })) as typeof globalThis.fetch;
    const mock403 = (async () => new Response('forbidden', { status: 403 })) as typeof globalThis.fetch;
    const mock500 = (async () => new Response(`echo ${secretVal}`, { status: 500 })) as typeof globalThis.fetch;

    await expect(maxNotify({ token: secretVal, chatId: 1, fetch: mock401 }).send('hi')).rejects.toThrow(MaxApiError);
    await expect(maxNotify({ token: secretVal, chatId: 1, fetch: mock403 }).send('hi')).rejects.toThrow(
      /cannot message first/,
    );
    try {
      await maxNotify({ token: secretVal, chatId: 1, fetch: mock500 }).send('hi');
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain(secretVal);
      expect(String(err)).toContain('[REDACTED]');
    }
  });

  it('aborts on timeout', async () => {
    const slowFetch = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          reject(e);
        });
      })) as typeof globalThis.fetch;

    const client = maxNotify({ token: 'k', chatId: 1, timeoutMs: 20, fetch: slowFetch });
    await expect(client.send('hi')).rejects.toThrow(/timed out/);
  });

  it('requires token and chatId/userId', async () => {
    vi.stubEnv('MAX_BOT_TOKEN', '');
    expect(() => maxNotify()).toThrow(/token is required/);
    const client = maxNotify({ token: 'k', fetch: (async () => new Response('{}')) as typeof globalThis.fetch });
    await expect(client.send('hi')).rejects.toThrow(/chatId or userId/);
    vi.unstubAllEnvs();
  });
});

describe('CLI & get-chat-id', () => {
  it('sends a message via CLI', async () => {
    const mockFetch = (async () =>
      new Response(JSON.stringify({ message: { body: { mid: 'm-cli' } } }), { status: 200 })) as typeof globalThis.fetch;

    const res = await runCli(['--chat', '123', 'Новая заявка'], {
      fetch: mockFetch,
      env: { MAX_BOT_TOKEN: 'synthetic-key' },
    });
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toBe('Sent (m-cli)');
  });

  it('prints chat_id from first update in get-chat-id mode', async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          updates: [{ update_type: 'bot_started', chat_id: 987654, user: { user_id: 111 } }],
          marker: 1,
        }),
        { status: 200 },
      )) as typeof globalThis.fetch;

    const res = await runCli(['get-chat-id'], {
      fetch: mockFetch,
      env: { MAX_BOT_TOKEN: 'synthetic-key' },
    });
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('update_type=bot_started');
    expect(res.stdout).toContain('chat_id=987654');
    expect(res.stdout).toContain('user_id=111');
  });

  it('extractChatIdFromUpdate handles message_created updates', () => {
    const out = extractChatIdFromUpdate({
      update_type: 'message_created',
      message: { recipient: { chat_id: -555 }, sender: { user_id: 77 } },
    });
    expect(out).toEqual({ updateType: 'message_created', chatId: -555, userId: 77 });
  });
});
