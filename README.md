**English** · [Русский](README.ru.md)

# max-notify

[![CI](https://github.com/web-frank/max-notify/actions/workflows/ci.yml/badge.svg)](https://github.com/web-frank/max-notify/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Send lead and form notifications to MAX messenger (`platform-api2.max.ru`) in one line of TypeScript, CLI, PHP, or curl. Zero runtime dependencies.

<!-- GIF: docs/demo.gif -->

> **Important: A MAX bot cannot message first.**
> Before a bot can send notifications to a person, that person must open the bot and press **Start** (`bot_started`), or add the bot to a group chat. `GET /chats` was removed in June 2026 — capture `chat_id` from incoming updates using `npx max-notify get-chat-id`.

## Install

```sh
npm install max-notify
```

## Example

```ts
import { maxNotify } from 'max-notify';

await maxNotify({ token: process.env.MAX_BOT_TOKEN, chatId: -100123456 }).send('New lead from website');

await maxNotify({ token: process.env.MAX_BOT_TOKEN, chatId: -100123456 }).sendLead({
  name: 'Alexey',
  phone: '+7 900 000-00-00',
  page: 'https://example.test/contact',
  utm: { utm_source: 'yandex', utm_campaign: 'brand' },
});
```

CLI:

```sh
export MAX_BOT_TOKEN="your-bot-token"
npx max-notify get-chat-id
npx max-notify --chat 123456 "New lead"
```

## API & Options

| Export / Option | Description |
| --- | --- |
| `maxNotify(config)` | Creates a client (`token`, `chatId`, `userId`, `baseUrl`, `timeoutMs`, `maxRetries`, `fetch`) |
| `client.send(text, opts?)` | Sends `POST /messages` (`format?: 'markdown' \| 'html'`, `attachments`, `notify`) |
| `client.sendLead(fields, opts?)` | Formats lead fields (`name`, `phone`, `email`, `message`, `page`, `utm`, `extra`) and sends |
| `client.getUpdates(opts?)` | Calls `GET /updates` for long polling (`limit`, `timeout`, `marker`, `types`) |
| `formatLead(fields)` | Pure helper returning formatted text |

### Error handling

- `429`: automatic exponential backoff retry (up to 3 retries, respects `Retry-After`).
- `401` / `403`: throws `MaxApiError` with status code; bot token is redacted from all error messages.
- Network timeouts: aborted via `AbortController` (`timeoutMs`, default 10s).

## How to register a MAX bot

1. Sign in to [business.max.ru](https://business.max.ru) with a verified organization or sole proprietor (ИП) profile.
2. Create a bot (up to 5 bots per organization; moderation applies) and copy the bot token.
3. Add the bot to your notification group (or press **Start** in DM), then run `npx max-notify get-chat-id` to print the `chat_id`.
4. Note on TLS: `platform-api2.max.ru` uses Russian Ministry of Digital Development (Минцифры РФ) CA certificates on some endpoints; ensure your server's CA bundle trusts them.

## Integrations

- **Website form (server-side only):** submit your HTML form to your own backend endpoint (Node/PHP/etc.) and call `maxNotify` there. **Never put `MAX_BOT_TOKEN` in browser JavaScript.**
- **PHP (single file, zero dependencies):** copy [php/MaxNotify.php](php/MaxNotify.php) (`ext-curl` + `ext-json`).
- **curl:**
  ```sh
  curl -X POST "https://platform-api2.max.ru/messages?chat_id=123456" \
    -H "Authorization: $MAX_BOT_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"text":"New lead"}'
  ```
- **WordPress / Tilda / Bitrix24:** point the form webhook to a tiny serverless/Node/PHP relay that validates the webhook secret and forwards via `maxNotify`.
- **n8n:** use the built-in [HTTP Request node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) with `POST https://platform-api2.max.ru/messages?chat_id=...` and header `Authorization: <token>`.

## What it doesn't do

It is a thin notification sender, not a full bot framework, webhook server, or CRM bridge. It does not upload media files or maintain conversation state.

## Sources

- [MAX Developer Documentation](https://dev.max.ru)
- [MAX Business Portal](https://business.max.ru)
- [Official TypeScript client reference (`max-messenger/max-bot-api-client-ts`)](https://github.com/max-messenger/max-bot-api-client-ts)

## Development

```sh
npm ci
npm run typecheck
npm run build
npm test
```

## License

MIT © 2026 Daniel Raskopin.

---

> **Test project.** Verified only against a mock MAX server, not yet against a live MAX bot. Expect API differences and please report them in issues.
