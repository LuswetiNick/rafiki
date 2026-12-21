```
npm install
npm run dev
```

```
open http://localhost:3000
```

## Telegram echo bot

Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` in the app's runtime
environment. For local development with `.env.local`, run:

```sh
pnpm exec tsx watch --env-file=.env.local src/index.ts
```

Once the app has a public HTTPS URL, register `/telegram/webhook` with
Telegram. Use the same webhook secret in the app and in `setWebhook`:

```sh
TELEGRAM_WEBHOOK_URL=https://your-host.example/telegram/webhook \
  node --env-file=.env.local --input-type=module <<'EOF'
const { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_WEBHOOK_URL } = process.env
if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET || !TELEGRAM_WEBHOOK_URL) {
  throw new Error('Set the Telegram bot token, webhook secret, and webhook URL')
}

const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  redirect: 'error',
  body: JSON.stringify({
    url: TELEGRAM_WEBHOOK_URL,
    secret_token: TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ['message'],
  }),
}).catch(() => null)
const result = await response?.json().catch(() => null)
if (!response?.ok || result?.ok !== true) {
  throw new Error(`Telegram webhook registration failed (HTTP ${response?.status ?? 'unavailable'})`)
}
console.log('Telegram webhook registered')
EOF
```

Send the bot a message to see it copied back to the same chat. Telegram
supports copying text and media, with some
[message type exceptions](https://core.telegram.org/bots/api#copymessage).
