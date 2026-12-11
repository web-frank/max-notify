export const DEFAULT_MAX_API_URL = 'https://platform-api2.max.ru';

export type MaxTextFormat = 'markdown' | 'html';

export interface MaxNotifyConfig {
  token?: string;
  chatId?: string | number;
  userId?: string | number;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface SendMessageOptions {
  chatId?: string | number;
  userId?: string | number;
  format?: MaxTextFormat;
  attachments?: unknown[];
  notify?: boolean;
}

export interface LeadFields {
  title?: string;
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
  page?: string;
  utm?: Record<string, string | undefined>;
  extra?: Record<string, string | undefined>;
}

export interface MaxSendResponse {
  message?: {
    body?: {
      mid?: string;
      text?: string;
    };
  };
  [key: string]: unknown;
}

export interface MaxUpdateEvent {
  update_type?: string;
  timestamp?: number;
  chat_id?: number | string;
  user?: { user_id?: number | string; name?: string; username?: string };
  message?: {
    recipient?: { chat_id?: number | string; user_id?: number | string };
    sender?: { user_id?: number | string; name?: string };
    body?: { text?: string; mid?: string };
  };
  [key: string]: unknown;
}

export interface MaxUpdatesResponse {
  updates?: MaxUpdateEvent[];
  marker?: number | null;
}

export class MaxApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'MaxApiError';
    this.status = status;
    this.code = code;
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeErrorBody(raw: string, token: string): string {
  if (!token) return raw;
  return raw.split(token).join('[REDACTED]');
}

/**
 * Formats a lead object into a clean plain/Markdown notification message.
 */
export function formatLead(fields: LeadFields): string {
  const lines: string[] = [];
  lines.push(fields.title ?? 'Новая заявка');
  if (fields.name) lines.push(`Имя: ${fields.name}`);
  if (fields.phone) lines.push(`Телефон: ${fields.phone}`);
  if (fields.email) lines.push(`Email: ${fields.email}`);
  if (fields.message) lines.push(`Сообщение: ${fields.message}`);
  if (fields.page) lines.push(`Страница: ${fields.page}`);

  if (fields.utm) {
    const utmPairs = Object.entries(fields.utm)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${v}`);
    if (utmPairs.length > 0) {
      lines.push(`UTM: ${utmPairs.join(', ')}`);
    }
  }

  if (fields.extra) {
    for (const [k, v] of Object.entries(fields.extra)) {
      if (v !== undefined && v !== '') {
        lines.push(`${k}: ${v}`);
      }
    }
  }

  return lines.join('\n');
}

export function extractChatIdFromUpdate(update: MaxUpdateEvent): {
  updateType: string;
  chatId?: string | number;
  userId?: string | number;
} | null {
  const updateType = update.update_type ?? 'unknown';
  // UNVERIFIED: verify exact chat_id / user_id paths across bot_started, bot_added, message_created against live dev.max.ru responses.
  const chatId = update.chat_id ?? update.message?.recipient?.chat_id;
  const userId = update.user?.user_id ?? update.message?.sender?.user_id ?? update.message?.recipient?.user_id;
  if (chatId === undefined && userId === undefined) {
    return null;
  }
  return { updateType, chatId, userId };
}

export interface MaxNotifier {
  send(text: string, opts?: SendMessageOptions): Promise<MaxSendResponse>;
  sendLead(fields: LeadFields, opts?: SendMessageOptions): Promise<MaxSendResponse>;
  getUpdates(opts?: { limit?: number; timeout?: number; marker?: number; types?: string[] }): Promise<MaxUpdatesResponse>;
}

/**
 * Creates a lightweight MAX Bot API notifier client.
 * Token is taken from `config.token` or `process.env.MAX_BOT_TOKEN` and is never logged.
 */
export function maxNotify(config: MaxNotifyConfig = {}): MaxNotifier {
  const token = config.token ?? process.env.MAX_BOT_TOKEN ?? '';
  if (!token) {
    throw new Error('MAX bot token is required (pass { token } or set MAX_BOT_TOKEN)');
  }

  const baseUrl = (config.baseUrl ?? DEFAULT_MAX_API_URL).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? 10_000;
  const maxRetries = config.maxRetries ?? 3;
  const baseBackoffMs = config.baseBackoffMs ?? 500;
  const fetchImpl = config.fetch ?? globalThis.fetch;
  const sleep = config.sleep ?? defaultSleep;

  async function request<T>(method: 'GET' | 'POST', pathAndQuery: string, body?: unknown): Promise<T> {
    const url = `${baseUrl}${pathAndQuery}`;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers: Record<string, string> = {
          // MAX Bot API expects raw token in Authorization header (no "Bearer " prefix).
          Authorization: token,
        };
        if (body !== undefined) {
          headers['Content-Type'] = 'application/json';
        }

        const res = await fetchImpl(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });

        const text = await res.text();
        if (res.ok) {
          return (text ? JSON.parse(text) : {}) as T;
        }

        if (res.status === 429 && attempt < maxRetries) {
          const retryAfter = Number(res.headers.get('retry-after'));
          const delayMs =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? retryAfter * 1000
              : baseBackoffMs * Math.pow(2, attempt);
          await sleep(delayMs);
          continue;
        }

        const safeBody = sanitizeErrorBody(text, token);
        let parsedCode: string | undefined;
        try {
          const parsed = JSON.parse(text) as { code?: string };
          parsedCode = parsed.code;
        } catch {
          // ignore non-JSON error body
        }

        if (res.status === 401) {
          throw new MaxApiError('Unauthorized: check MAX_BOT_TOKEN (401)', 401, parsedCode);
        }
        if (res.status === 403) {
          throw new MaxApiError(
            'Forbidden (403): bot cannot message first; recipient must press Start or add bot to the group',
            403,
            parsedCode,
          );
        }
        throw new MaxApiError(`MAX API error HTTP ${res.status}: ${safeBody.slice(0, 200)}`, res.status, parsedCode);
      } catch (err) {
        if (err instanceof MaxApiError) {
          throw err;
        }
        if (err instanceof Error && err.name === 'AbortError') {
          throw new MaxApiError(`Request timed out after ${timeoutMs}ms`, 0, 'TIMEOUT');
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    }

    throw new MaxApiError('Exceeded maximum retries after HTTP 429', 429, 'RATE_LIMIT');
  }

  async function send(text: string, opts: SendMessageOptions = {}): Promise<MaxSendResponse> {
    const chatId = opts.chatId ?? config.chatId;
    const userId = opts.userId ?? config.userId;

    if (chatId === undefined && userId === undefined) {
      throw new Error('Either chatId or userId must be provided');
    }

    const params = new URLSearchParams();
    if (chatId !== undefined) params.set('chat_id', String(chatId));
    else if (userId !== undefined) params.set('user_id', String(userId));

    const payload: Record<string, unknown> = { text };
    if (opts.format) payload.format = opts.format;
    if (opts.attachments) payload.attachments = opts.attachments;
    if (opts.notify !== undefined) payload.notify = opts.notify;

    return request<MaxSendResponse>('POST', `/messages?${params.toString()}`, payload);
  }

  async function sendLead(fields: LeadFields, opts: SendMessageOptions = {}): Promise<MaxSendResponse> {
    return send(formatLead(fields), opts);
  }

  async function getUpdates(
    opts: { limit?: number; timeout?: number; marker?: number; types?: string[] } = {},
  ): Promise<MaxUpdatesResponse> {
    const params = new URLSearchParams();
    if (opts.limit !== undefined) params.set('limit', String(opts.limit));
    if (opts.timeout !== undefined) params.set('timeout', String(opts.timeout));
    if (opts.marker !== undefined) params.set('marker', String(opts.marker));
    if (opts.types && opts.types.length > 0) params.set('types', opts.types.join(','));
    const qs = params.toString();
    // UNVERIFIED: confirm exact GET /updates query parameter names (limit, timeout, marker, types) on live dev.max.ru.
    return request<MaxUpdatesResponse>('GET', qs ? `/updates?${qs}` : '/updates');
  }

  return { send, sendLead, getUpdates };
}
