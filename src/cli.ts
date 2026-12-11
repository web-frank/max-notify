import { extractChatIdFromUpdate, maxNotify, type MaxTextFormat } from './index.js';

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export async function runCli(
  argv: readonly string[],
  deps: { fetch?: typeof globalThis.fetch; env?: Record<string, string | undefined> } = {},
): Promise<CliResult> {
  const args = [...argv];
  const env = deps.env ?? process.env;

  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    return {
      exitCode: 0,
      stdout: [
        'Usage:',
        '  max-notify --chat <chat_id> [--format markdown|html] "<message>"',
        '  max-notify --user <user_id> "<message>"',
        '  max-notify get-chat-id [--timeout 30]',
        '',
        'Environment: MAX_BOT_TOKEN (required unless --token is passed), MAX_CHAT_ID (optional default).',
      ].join('\n'),
      stderr: '',
    };
  }

  let token = env.MAX_BOT_TOKEN;
  let chatId = env.MAX_CHAT_ID;
  let userId: string | undefined;
  let format: MaxTextFormat | undefined;
  let timeoutSec = 30;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--token') token = args[++i];
    else if (arg === '--chat') chatId = args[++i];
    else if (arg === '--user') userId = args[++i];
    else if (arg === '--format') format = args[++i] as MaxTextFormat;
    else if (arg === '--timeout') timeoutSec = Number(args[++i]);
    else if (arg.startsWith('-')) {
      return { exitCode: 2, stdout: '', stderr: `Unknown option: ${arg}` };
    } else {
      positional.push(arg);
    }
  }

  try {
    const client = maxNotify({
      token,
      chatId,
      userId,
      timeoutMs: Math.max(timeoutSec * 1000 + 5000, 10_000),
      fetch: deps.fetch,
    });

    if (positional[0] === 'get-chat-id') {
      const res = await client.getUpdates({ limit: 10, timeout: timeoutSec });
      const updates = res.updates ?? [];
      for (const upd of updates) {
        const extracted = extractChatIdFromUpdate(upd);
        if (extracted) {
          const lines = [`update_type=${extracted.updateType}`];
          if (extracted.chatId !== undefined) lines.push(`chat_id=${extracted.chatId}`);
          if (extracted.userId !== undefined) lines.push(`user_id=${extracted.userId}`);
          return { exitCode: 0, stdout: lines.join('\n'), stderr: '' };
        }
      }
      return {
        exitCode: 1,
        stdout: '',
        stderr: 'No updates received. Press "Start" in your bot or add the bot to a group, then retry.',
      };
    }

    const message = positional.join(' ').trim();
    if (!message) {
      return { exitCode: 2, stdout: '', stderr: 'Missing message text.' };
    }

    const res = await client.send(message, { format });
    const mid = res.message?.body?.mid ?? 'ok';
    return { exitCode: 0, stdout: `Sent (${mid})`, stderr: '' };
  } catch (err) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
    };
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('cli.js') || process.argv[1].endsWith('max-notify'));

if (isDirectExecution) {
  runCli(process.argv.slice(2)).then((res) => {
    if (res.stdout) process.stdout.write(`${res.stdout}\n`);
    if (res.stderr) process.stderr.write(`${res.stderr}\n`);
    process.exitCode = res.exitCode;
  });
}
