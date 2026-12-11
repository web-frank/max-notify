[English](README.md) · **Русский**

# max-notify

[![CI](https://github.com/web-frank/max-notify/actions/workflows/ci.yml/badge.svg)](https://github.com/web-frank/max-notify/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Отправка заявок и уведомлений в мессенджер MAX (`platform-api2.max.ru`) одной строкой: TypeScript/Node-клиент, CLI, один PHP-файл и curl. Ноль runtime-зависимостей.

<!-- GIF: docs/demo.gif -->

> **Важно: бот MAX не может писать первым.**
> Чтобы бот мог отправлять сообщения, получатель должен один раз нажать **«Начать»** (`bot_started`), либо бота нужно добавить в нужную группу. Метод `GET /chats` убран с июня 2026 года — получить `chat_id` можно командой `npx max-notify get-chat-id`.

## Установка

```sh
npm install max-notify
```

## Пример

```ts
import { maxNotify } from 'max-notify';

await maxNotify({ token: process.env.MAX_BOT_TOKEN, chatId: -100123456 }).send('Новая заявка с сайта');

await maxNotify({ token: process.env.MAX_BOT_TOKEN, chatId: -100123456 }).sendLead({
  name: 'Алексей',
  phone: '+7 900 000-00-00',
  page: 'https://example.test/contact',
  utm: { utm_source: 'yandex', utm_campaign: 'brand' },
});
```

CLI:

```sh
export MAX_BOT_TOKEN="ваш-токен-бота"
npx max-notify get-chat-id
npx max-notify --chat 123456 "Новая заявка"
```

## API и опции

| Экспорт / опция | Описание |
| --- | --- |
| `maxNotify(config)` | Создаёт клиент (`token`, `chatId`, `userId`, `baseUrl`, `timeoutMs`, `maxRetries`, `fetch`) |
| `client.send(text, opts?)` | Отправляет `POST /messages` (`format?: 'markdown' \| 'html'`, `attachments`, `notify`) |
| `client.sendLead(fields, opts?)` | Форматирует заявку (`name`, `phone`, `email`, `message`, `page`, `utm`, `extra`) и отправляет |
| `client.getUpdates(opts?)` | Запрашивает обновления `GET /updates` (`limit`, `timeout`, `marker`, `types`) |
| `formatLead(fields)` | Чистая функция форматирования заявки в текст |

### Обработка ошибок

- `429`: автоматический повтор с экспоненциальной паузой (до 3 попыток, учитывает `Retry-After`).
- `401` / `403`: выбрасывает `MaxApiError`; токен вырезается из всех сообщений об ошибках.
- Таймауты сети: отмена через `AbortController` (`timeoutMs`, по умолчанию 10 с).

## Как зарегистрировать бота MAX

1. Зайдите на [business.max.ru](https://business.max.ru) с подтверждённым профилем компании или ИП.
2. Создайте бота (до 5 ботов на организацию, есть модерация) и сохраните токен.
3. Добавьте бота в группу для заявок (или нажмите «Начать» в личном чате) и запустите `npx max-notify get-chat-id`.
4. Примечание по TLS: `platform-api2.max.ru` использует сертификаты Минцифры РФ — убедитесь, что они установлены в доверенном хранилище сервера.

## Примеры интеграции

- **Сайт (только на сервере):** форма отправляет POST на ваш бэкенд (Node/PHP), а бэкенд вызывает `maxNotify`. **Никогда не кладите `MAX_BOT_TOKEN` в браузерный JS.**
- **PHP (один файл, без зависимостей):** скопируйте [php/MaxNotify.php](php/MaxNotify.php) (`ext-curl` + `ext-json`).
- **curl:**
  ```sh
  curl -X POST "https://platform-api2.max.ru/messages?chat_id=123456" \
    -H "Authorization: $MAX_BOT_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"text":"Новая заявка"}'
  ```
- **WordPress / Tilda / Bitrix24:** настройте вебхук формы на ваш небольшой серверный обработчик (Node/PHP), который проверяет секрет вебхука и пересылает заявку через `maxNotify`.
- **n8n:** стандартный узел [HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) на `POST https://platform-api2.max.ru/messages?chat_id=...` с заголовком `Authorization: <токен>`.

## Чего это не делает

Это тонкий клиент для отправки уведомлений, а не фреймворк для диалоговых ботов, не webhook-сервер и не CRM-мост.

## Источники

- [Документация разработчиков MAX](https://dev.max.ru)
- [Портал MAX для бизнеса](https://business.max.ru)
- [Официальный TS-клиент (`max-messenger/max-bot-api-client-ts`)](https://github.com/max-messenger/max-bot-api-client-ts)

## Разработка

```sh
npm ci
npm run typecheck
npm run build
npm test
```

## Лицензия

MIT © 2026 Daniel Raskopin.

---

> **Тестовый проект.** Проверен только на тестовом сервере MAX, не на живом боте. Возможны расхождения с настоящим API, о них можно писать в issues.
