<?php
declare(strict_types=1);

/**
 * Single-file zero-dependency MAX messenger notifier for PHP (requires ext-curl and ext-json).
 * Usage:
 *   $max = new MaxNotify(getenv('MAX_BOT_TOKEN'), getenv('MAX_CHAT_ID'));
 *   $max->send("Новая заявка с сайта");
 */
final class MaxNotify
{
    private string $token;
    private string $chatId;
    private string $baseUrl;
    private int $timeoutSec;

    public function __construct(
        string $token,
        string $chatId,
        string $baseUrl = 'https://platform-api2.max.ru',
        int $timeoutSec = 10
    ) {
        if ($token === '') {
            throw new InvalidArgumentException('MAX bot token is required.');
        }
        if ($chatId === '') {
            throw new InvalidArgumentException('MAX chat_id is required.');
        }
        $this->token = $token;
        $this->chatId = $chatId;
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->timeoutSec = $timeoutSec;
    }

    /**
     * @param array<string, mixed> $options Optional keys: format ('markdown'|'html'), attachments, notify
     * @return array<string, mixed>
     */
    public function send(string $text, array $options = []): array
    {
        $url = $this->baseUrl . '/messages?chat_id=' . rawurlencode($this->chatId);
        $payload = array_merge(['text' => $text], $options);
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

        $maxRetries = 3;
        for ($attempt = 0; $attempt <= $maxRetries; $attempt++) {
            $ch = curl_init($url);
            if ($ch === false) {
                throw new RuntimeException('Failed to initialize cURL.');
            }

            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => $this->timeoutSec,
                CURLOPT_HTTPHEADER => [
                    'Authorization: ' . $this->token,
                    'Content-Type: application/json',
                ],
                CURLOPT_POSTFIELDS => $json,
            ]);

            $body = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $err = curl_error($ch);

            if ($body === false) {
                throw new RuntimeException('MAX API network error: ' . $err);
            }

            if ($status >= 200 && $status < 300) {
                $decoded = json_decode((string) $body, true);
                return is_array($decoded) ? $decoded : [];
            }

            if ($status === 429 && $attempt < $maxRetries) {
                usleep((int) (500000 * (2 ** $attempt)));
                continue;
            }

            $safeBody = str_replace($this->token, '[REDACTED]', (string) $body);
            throw new RuntimeException("MAX API HTTP {$status}: " . substr($safeBody, 0, 200), $status);
        }

        throw new RuntimeException('MAX API rate limit exceeded after retries.', 429);
    }
}
