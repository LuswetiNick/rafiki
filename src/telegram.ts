import { timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'

type TelegramMessage = {
  message_id: number
  chat: { id: number }
  from?: { is_bot: boolean }
  message_thread_id?: number
  direct_messages_topic?: { topic_id: number }
}

type TelegramUpdate = {
  update_id: number
  message?: TelegramMessage
}

const telegram = new Hono()
const recentUpdates = new Set<number>()
const pendingUpdates = new Map<number, Promise<boolean>>()
const recentUpdateLimit = 1000

async function copyMessage(token: string, message: TelegramMessage) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/copyMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: message.chat.id,
        from_chat_id: message.chat.id,
        message_id: message.message_id,
        message_thread_id: message.message_thread_id,
        direct_messages_topic_id: message.direct_messages_topic?.topic_id,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    const result = await response.json() as { ok?: boolean; error_code?: number }
    if (response.ok && result.ok === true) {
      return true
    }
    if (result.ok === false && (result.error_code === 400 || result.error_code === 403)) {
      // Telegram cannot copy every message, and retrying a rejected copy won't help.
      return true
    }
    console.error('Telegram copyMessage failed', { status: response.status })
  } catch {
    console.error('Telegram copyMessage request failed')
  }
  return false
}

telegram.post('/webhook', async (c) => {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!token || !secret) {
    return c.json({ error: 'Telegram webhook is not configured' }, 503)
  }

  const expected = Buffer.from(secret)
  const received = Buffer.from(c.req.header('X-Telegram-Bot-Api-Secret-Token') ?? '')
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const update = await c.req.json<TelegramUpdate>().catch(() => null)
  if (!update || !Number.isSafeInteger(update.update_id)) {
    return c.json({ error: 'Invalid Telegram update' }, 400)
  }

  const message = update.message
  if (message === undefined) {
    return c.json({ ok: true })
  }
  if (!message || !Number.isSafeInteger(message.message_id) || !Number.isSafeInteger(message.chat?.id)) {
    return c.json({ error: 'Invalid Telegram message' }, 400)
  }
  if (message.from?.is_bot || message.message_id === 0 || recentUpdates.has(update.update_id)) {
    return c.json({ ok: true })
  }

  let pending = pendingUpdates.get(update.update_id)
  if (!pending) {
    pending = copyMessage(token, message).then((handled) => {
      pendingUpdates.delete(update.update_id)
      if (handled) {
        recentUpdates.add(update.update_id)
        const oldest = recentUpdates.values().next().value
        if (recentUpdates.size > recentUpdateLimit && oldest !== undefined) {
          recentUpdates.delete(oldest)
        }
      }
      return handled
    })
    pendingUpdates.set(update.update_id, pending)
  }

  if (!await pending) {
    return c.json({ error: 'Telegram copy failed' }, 502)
  }
  return c.json({ ok: true })
})

export default telegram
