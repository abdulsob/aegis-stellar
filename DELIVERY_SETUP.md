# Vigil delivery setup — $0, get flagged wherever you want

Live with no account and no secret: in-app feed, RSS `GET /api/flags/rss`,
API `GET /api/flags`, and subscriber-supplied https webhook / Discord webhook /
Slack webhook. Discord and Slack need no Vigil server or workspace: each
subscriber pastes a webhook URL from their own server/workspace, Vigil posts
the flag there. Vigil cannot create or test a Discord/Slack webhook without
that subscriber's server/workspace — payloads are unit-tested with a fake
fetch and labelled not live-sent until a real target is supplied.

Founder account actions that are unavoidable (secrets go only into Vercel
Environment Variables, Production, Sensitive — never chat, code or files):

## 1. Telegram — new Vigil bot (do not reuse the Tailproof bot)

The existing connected Telegram bot is Tailproof (`@tailproof_bot`); reusing
it would send Vigil flags under the Tailproof identity, so it is not used.

1. In Telegram open `@BotFather` → `/newbot` → name `Vigil` → username e.g.
   `vigil_stellar_bot` (must end in `bot`; pick any free name).
2. BotFather returns a token. Paste it only into Vercel:
   Project `vigil-stellar` → Settings → Environment Variables →
   `TELEGRAM_BOT_TOKEN` = that token, Production, Sensitive. Also set `TELEGRAM_WEBHOOK_SECRET` to a long random value, redeploy, then call Telegram `setWebhook` with url `https://vigil-stellar-abdulsobs-projects.vercel.app/api/telegram/webhook` and the same secret_token. Pressing Start then replies with the user's numeric chat id; personal @usernames cannot receive bot messages. A 401 delivery means the saved token is invalid or was revoked/rotated — replace it and redeploy.
3. Optional but recommended, set `DELIVERY_ENCRYPTION_KEY` (below) so
   subscribers may alternatively use their own bot token, stored
   AES-256-GCM encrypted.
4. Redeploy, open Vigil → Flags → subscribe Telegram with your numeric chat
   id or `@channel`, Send test flag. To get a chat id: message the new bot
   `/start`, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` in
   your own browser (never share that URL) and read `chat.id`. For a channel,
   add the bot as admin and use `@channelname`.

## 2. Encryption key for user-supplied bot tokens

Generate locally, paste only into Vercel as Sensitive Production env
`DELIVERY_ENCRYPTION_KEY`, then clear the terminal:

```bash
openssl rand -base64 32
```

Vigil accepts only a 32-byte base64/base64url or 64-char hex key and rejects
weak/short keys. Rotating it makes previously stored user bot tokens
undecryptable (subscribers re-subscribe); the Vigil bot route is unaffected.

## 3. Email — Resend free

Resend free is $0 (3,000 emails/month, 100/day at time of writing; verify on
resend.com/pricing). Before a domain is verified, the shared
`onboarding@resend.dev` sender can only email the Resend account owner's own
address — it cannot email subscribers. To email subscribers you must verify
a domain you control.

1. Sign up at resend.com (free, no card).
2. Domains → Add domain (a subdomain you control, e.g. `notify.<yourdomain>`)
   → add the DKIM/SPF DNS records Resend shows at your DNS provider → wait
   for Verified.
3. API Keys → Create, Sending access, restricted to that domain.
4. In Vercel Production Sensitive env set `RESEND_API_KEY` = that key and
   `VIGIL_EMAIL_FROM` = `Vigil <flags@notify.<yourdomain>>`.
5. Redeploy, subscribe your own email in Vigil → Flags, Send test flag.

Without a domain, email subscriptions are stored and honestly labelled
pending-sender/test-only; RSS and mailto remain the fallback.

## 4. Discord (subscriber-side, $0)

Discord server → Server Settings → Integrations → Webhooks → New Webhook →
choose channel → Copy Webhook URL → paste into Vigil Flags subscribe
(channel Discord). Send test flag. Vigil validates `discord.com/api/webhooks/…`.

## 5. Slack (subscriber-side, $0)

Slack workspace → Apps → Incoming Webhooks → Add to Slack → choose channel →
copy `https://hooks.slack.com/services/…` URL → paste into Vigil Flags
subscribe (channel Slack). Send test flag.

## Env summary (Vercel Production, Sensitive, never committed)

| Name | Needed for | Source |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Vigil Telegram bot | BotFather new Vigil bot |
| `TELEGRAM_WEBHOOK_SECRET` | /start chat-id reply webhook | long random value; same value in setWebhook secret_token |
| `DELIVERY_ENCRYPTION_KEY` | subscribers' own bot tokens | `openssl rand -base64 32` |
| `RESEND_API_KEY` | email sending | Resend, sending-access key |
| `VIGIL_EMAIL_FROM` | email to subscribers | verified Resend domain |

Status without secrets: `GET /api/flags` delivery status reports each channel
configured / not configured / invalid. Delivery attempts are logged; test
flags are labelled `[TEST]`.
