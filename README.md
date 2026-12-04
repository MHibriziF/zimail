<div align="center">

<img src="static/favicon.svg" width="72" height="72" alt="">

# Zimail

**Email on your own domain, running on Cloudflare's free tier.**<br>
`you@yourdomain.com` with a fast web client, calendar and video meetings. No mailbox provider, no servers to maintain.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)

[![Deploy this fork](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MHibriziF/zimail)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/inbox-dark.webp">
  <img src="docs/screenshots/inbox-light.webp" alt="Zimail's inbox: folders and labels on the left, conversations in the middle, an open message on the right">
</picture>

[![Set up syncing](https://img.shields.io/badge/Set%20up%20syncing-once-0969da)](../../new/main/.github/workflows?filename=sync-upstream.yml&value=name%3A%20Sync%20from%20upstream%0Aon%3A%0A%20%20schedule%3A%0A%20%20%20%20-%20cron%3A%20'23%204%20*%20*%201'%0A%20%20workflow_dispatch%3A%0Apermissions%3A%0A%20%20contents%3A%20write%0A%20%20pull-requests%3A%20write%0Ajobs%3A%0A%20%20sync%3A%0A%20%20%20%20if%3A%20github.repository%20!%3D%20'MHibriziF%2Fzimail'%20%26%26%20github.event.repository.fork%20!%3D%20true%0A%20%20%20%20runs-on%3A%20ubuntu-latest%0A%20%20%20%20steps%3A%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fcheckout%40v5%0A%20%20%20%20%20%20%20%20with%3A%0A%20%20%20%20%20%20%20%20%20%20fetch-depth%3A%200%0A%20%20%20%20%20%20-%20run%3A%20curl%20-fsSL%20https%3A%2F%2Fraw.githubusercontent.com%2FMHibriziF%2Fzimail%2Fmain%2Fscripts%2Fsync-upstream.sh%20%7C%20bash%0A%20%20%20%20%20%20%20%20env%3A%0A%20%20%20%20%20%20%20%20%20%20SYNC_PUBLISH%3A%20'1'%0A%20%20%20%20%20%20%20%20%20%20BASE%3A%20%24%7B%7B%20github.event.repository.default_branch%20%7D%7D%0A%20%20%20%20%20%20%20%20%20%20GH_TOKEN%3A%20%24%7B%7B%20github.token%20%7D%7D%0A)

[![Sync now](https://img.shields.io/badge/Sync%20now-get%20the%20latest%20Zimail-2ea44f)](../../actions/workflows/sync-upstream.yml)

Installed with the Deploy button? Press **Set up syncing** once, then **Sync
now** whenever you want the latest ([how it works](#staying-up-to-date)).

> **This is a fork of [DivinPrince/quickinbox](https://github.com/DivinPrince/quickinbox)**,
> the original project by [Irasubiza Divin Prince](https://github.com/DivinPrince).
> Everything below that is not marked as an addition came from there, and the
> credit for it goes there. This fork adds the features listed under
> [What this fork adds](#what-this-fork-adds).

## A quick tour

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/context-menu.webp" alt="Right-click menu on a conversation, with open, reply, label, archive and spam actions">
      <p><b>Every action a right-click away.</b> Reply, label, archive, report spam or find everything from a sender, from the list, without opening the mail. Or never touch the mouse: <kbd>r</kbd> <kbd>a</kbd> <kbd>f</kbd> <kbd>e</kbd> <kbd>l</kbd> and <kbd>Ctrl</kbd> <kbd>K</kbd>.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/compose.webp" alt="The composer, with recipient chips, formatting and a Send button with schedule options">
      <p><b>A composer that keeps up.</b> Recipient chips, your signature in place, <a href="#scheduled-send">scheduled send</a>, a 10-second undo, and <a href="#ai-assistant">Write with AI</a> on Cloudflare's free models.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/calendar.webp" alt="Month view of the calendar with events and today's agenda">
      <p><b>Calendar beside your mail.</b> Month and agenda views, <a href="#other-calendars">Google, Outlook and iCloud calendars</a> pulled in, and <a href="#reservation-pages">booking pages</a> people can pick a slot from.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/phone.webp" alt="Zimail on a phone: the inbox in light mode and an open message in dark mode">
      <p><b>At home on a phone.</b> Install it to your home screen, with a bottom bar in thumb reach, push notifications and the same shortcuts on a keyboard.</p>
    </td>
  </tr>
</table>

### Make it yours

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/custom-theme.webp" alt="The inbox in dark mode with the Midnight colour preset and a violet accent">
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/personalise.webp" alt="Settings, Personalise: accent colours, colour presets and the palette editor">
    </td>
  </tr>
</table>

**Settings → Appearance → Personalise** changes the accent, the whole palette
for light and dark, density, text size, font, corners and pane widths. Drag the
sidebar and list edges to resize them, share a theme as a file, or go further
with your own CSS and the built-in guide to what it can style. Everything
follows your account to every device.

Prefer a denser, more traditional layout? Switch to the **Classic** interface in
the same place.

<img src="docs/screenshots/classic.webp" alt="The Classic interface: a single-row inbox with checkboxes, stars and inbox tabs">

## Features

- **Real mail in and out** — the provider delivers straight into the Worker, nothing is polled
- **Threads** — replies group into conversations, quoted history collapses; conversations never mix messages from different domains
- **Attachments** — inbound files land in R2, outbound files upload from the composer
- **Safe HTML** — received HTML renders in a sandboxed iframe
- **Multiple domains and users** — per-user addresses, admin catch-all, unrouted-mail view; the combined inbox tags each conversation with the address it arrived on and can filter by it
- **Delivery status** — delivered / bounced / complained tracking
- **REST API, CLI, and MCP server** — send and read mail from scripts, the terminal, or AI agents
- Light and dark themes

## What this fork adds

On top of everything upstream ships:

- **[AI assistant](#ai-assistant)** — **Write with AI** drafts and polishes emails and replies, **Ask AI** answers questions about your mail and calendar and prepares events for you to add, and inbox tabs are sorted by Cloudflare's own model, **Clef**, the way Gmail does it. Free on Cloudflare Workers AI, no API key, and it never sends or saves anything by itself.
- **[Video meetings](#video-meetings-optional)** — LiveKit calls joined with a short, reusable code (`abc-defg-hij`) or its link, no account needed for guests. Camera and mic preview before joining, an optional waiting room where the host lets people in, screen sharing, background blur or replacement, picture-in-picture, a participants list and chat, raised hands and emoji reactions, a grid that fits the stage and pages through bigger calls, [live captions and a transcript](#captions-and-transcript), and [recording](#recording-a-meeting) in the browser. **Compose → New meeting**, or the **Meetings** view.
- **[Calendar](#calendar)** — month and agenda views next to the mailbox, with today's and tomorrow's events in the sidebar. Pull in [Google, Outlook or iCloud calendars](#other-calendars) by their iCal address, [publish yours](#sharing-your-calendar) as a private link they can subscribe to, and share [reservation pages](#reservation-pages) where people book a free slot — checked against every calendar you have, sent as a real calendar invitation, and optionally with its own meeting room. **Calendar** in the sidebar.
- **Scheduled send** — pick any future date and time, or one of the presets, from the caret beside **Send**. The message waits in your own outbox and a [cron trigger](#scheduled-send) delivers it, so it works on either mail provider and is not capped at a provider's hold-until horizon. Recall it back to a draft any time before it goes.
- **Undo send** — every message waits 10 seconds after **Send**, with an **Undo** that brings it back to the composer.
- **Composer** — your signature sits in the editor where you can see and change it before sending, links are added and edited from a small popover, and the toolbar keeps your cursor where it was.
- **Two-factor authentication** — TOTP from any authenticator app, with single-use backup codes, asked for at sign-in. **Settings → Two-factor authentication**.
- **Recovery address** — link a second mailbox you already own to the account. It is where security notices land and where forgotten-password links are sent, so losing access to this inbox does not lock you out of it. **Settings → Recovery address**.
- **Broader deletion** — trash that empties itself on a retention period you choose, and moving mail older than a given age to the trash, once or automatically every day. Drafts and scheduled messages are never touched, and deleting anything for good asks first. **Settings → Cleanup**.
- **Recipient chips** — To, Cc and Bcc turn what you have typed into a chip on space, comma, semicolon, <kbd>Enter</kbd> or <kbd>Tab</kbd>, so a mistyped address is visible before you send rather than after.
- **Recipient suggestions** — the composer offers addresses you have written to before as you type.
- **Time zone** — pick the zone your mail and your scheduled sends are read in, rather than trusting whatever the browser reports. **Settings → Time zone**.
- **Editable display name** — change the name recipients see on your mail without touching the database. **Settings → Account**.
- **Bahasa Indonesia**, alongside English, French, Spanish and Simplified Chinese. **Settings → Language**.

## Quick start

Click **Deploy this fork** above, or run the setup wizard locally:

```bash
bun run setup
# if bun isn't installed yet:
bash scripts/setup.sh
```

The wizard sets up your mail provider and domain, then deploys. Budget about 30
minutes — most of that is waiting on DNS. Updates: see
[Staying up to date](#staying-up-to-date).

You need:

1. A domain you control
2. A [Cloudflare](https://dash.cloudflare.com) account
3. Either a [Resend](https://resend.com) account, **or** the domain on Cloudflare DNS plus a Workers paid plan

## Staying up to date

**Installed with the Deploy button?** The button can't copy GitHub workflows,
so set up syncing once, from your repository's README:

1. Press **Set up syncing**, then **Commit changes**. That adds the sync
   workflow to your repository.
2. From then on, updates arrive once a week as a pull request; merge it and
   your mail redeploys. Press **Sync now**, then **Run workflow**, to get them
   right away.

[![Set up syncing](https://img.shields.io/badge/Set%20up%20syncing-once-0969da)](../../new/main/.github/workflows?filename=sync-upstream.yml&value=name%3A%20Sync%20from%20upstream%0Aon%3A%0A%20%20schedule%3A%0A%20%20%20%20-%20cron%3A%20'23%204%20*%20*%201'%0A%20%20workflow_dispatch%3A%0Apermissions%3A%0A%20%20contents%3A%20write%0A%20%20pull-requests%3A%20write%0Ajobs%3A%0A%20%20sync%3A%0A%20%20%20%20if%3A%20github.repository%20!%3D%20'MHibriziF%2Fzimail'%20%26%26%20github.event.repository.fork%20!%3D%20true%0A%20%20%20%20runs-on%3A%20ubuntu-latest%0A%20%20%20%20steps%3A%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fcheckout%40v5%0A%20%20%20%20%20%20%20%20with%3A%0A%20%20%20%20%20%20%20%20%20%20fetch-depth%3A%200%0A%20%20%20%20%20%20-%20run%3A%20curl%20-fsSL%20https%3A%2F%2Fraw.githubusercontent.com%2FMHibriziF%2Fzimail%2Fmain%2Fscripts%2Fsync-upstream.sh%20%7C%20bash%0A%20%20%20%20%20%20%20%20env%3A%0A%20%20%20%20%20%20%20%20%20%20SYNC_PUBLISH%3A%20'1'%0A%20%20%20%20%20%20%20%20%20%20BASE%3A%20%24%7B%7B%20github.event.repository.default_branch%20%7D%7D%0A%20%20%20%20%20%20%20%20%20%20GH_TOKEN%3A%20%24%7B%7B%20github.token%20%7D%7D%0A)

[![Sync now](https://img.shields.io/badge/Sync%20now-get%20the%20latest%20Zimail-2ea44f)](../../actions/workflows/sync-upstream.yml)

If an update overlaps with changes you made yourself, the pull request says
which files, and GitHub lets you **Resolve conflicts** right there. If a sync
says it can't open a pull request, turn on **Settings → Actions → General →
Allow GitHub Actions to create and approve pull requests** once.

**Forked it?** Use GitHub's **Sync fork** button. If Cloudflare deploys from
your fork (**Workers & Pages → Create → Import a repository**), syncing
redeploys it.

**Cloned it?**

```bash
git pull https://github.com/MHibriziF/zimail.git main
bun run deploy
```

Updates take care of database changes by themselves.

## Choosing a mail provider

One provider is active per deploy, selected by `EMAIL_PROVIDER` (`resend` is
the default; `cloudflare` and `smtp` are the alternatives). Do not point the
same domain's apex MX at two of them.

|                 | [Resend](https://resend.com)             | [Cloudflare Email Service](https://developers.cloudflare.com/email-service/) | SMTP                                              |
| --------------- | ---------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------- |
| Outbound        | Resend API                               | Workers `env.EMAIL.send()`                                                    | Any relay: Postmark, SES, Mailgun, Brevo, Postfix |
| Inbound         | Webhook → `/api/webhooks/resend`         | Worker `email()` handler                                                      | Raw MIME → `/api/webhooks/inbound`                |
| DNS             | Any DNS host                             | **Cloudflare DNS required**                                                   | Any DNS host                                      |
| Cost            | Resend free tier + Cloudflare            | Requires a **Workers paid** plan                                              | Whatever your relay charges                       |
| Delivery events | `delivered`, `bounced`, `complained`, …  | Accepted send is stored as `sent`                                             | Accepted send is stored as `sent`                 |

Pick Resend if your DNS lives elsewhere or you already use it. Pick Cloudflare
Email if the zone is already on Cloudflare and you want everything on one account.
Pick SMTP if you already have a relay or a mail server, or you self-host (below).

**The inbound webhook** takes raw MIME from anything that can POST it, whichever
provider sends. It is off until `INBOUND_WEBHOOK_SECRET` is set, and wants that
secret as `Authorization: Bearer …` (or as the Basic password, for forwarders
that only take a URL). It accepts a raw `message/rfc822` body, SendGrid Inbound
Parse in raw mode, and Mailgun routes that forward MIME. From your own MX, a
Postfix pipe is enough:

```bash
# Postfix master.cf:
#   zimail unix - n n - - pipe flags=R user=nobody argv=/usr/local/bin/zimail-inbound ${recipient}
# /usr/local/bin/zimail-inbound:
#!/bin/sh
exec curl --fail -sS --data-binary @- \
  -H "Authorization: Bearer $INBOUND_WEBHOOK_SECRET" -H "Content-Type: message/rfc822" \
  -H "X-Envelope-To: $1" https://mail.example.com/api/webhooks/inbound
```

### Switching providers

You can move an install to another provider without losing anything, for
example from Resend to an SMTP relay as you grow. Addresses, stored mail and
catch-alls stay where they are.

1. Set up the domain with the new provider, then set its settings and
   `EMAIL_PROVIDER`, and deploy.
2. In **Admin → Domains**, the domain is listed under the new provider. Click
   **Connect**. That links the existing domain to the new provider rather than
   adding a second one. The move is recorded under **Admin → Activity**.
   Between Cloudflare and SMTP there is nothing to move, because both know a
   domain by its name: the domain shows as connected, so click **Re-sync**
   instead.
3. Send yourself a test.
4. Set up receiving for the new provider before you move the MX. For Resend
   that is its webhook, for Cloudflare its Email Routing catch-all, and for SMTP
   a host that posts raw MIME to the inbound webhook with
   `INBOUND_WEBHOOK_SECRET` set (see [Choosing a mail provider](#choosing-a-mail-provider)).
   Then move the MX and send yourself a message from outside.

Mail sent before the switch keeps the delivery status it already had. Don't
disconnect the old domain first: disconnecting deletes its addresses.

## Manual setup

Only needed if you cannot run the wizard.

### 1. Install

```bash
bun install          # or: npm install
bunx wrangler login
```

Cloudflare Email Sending needs **Wrangler 4.123+** (older versions hit a
removed API path and 404).

### 2. D1 and R2

Nothing to create. The first `bun run deploy` creates the database and the
attachment bucket, and sets up the database by itself.

To serve from your own hostname, uncomment the `routes` block in
`wrangler.jsonc` — the zone must be on the same Cloudflare account.

Then follow **exactly one** provider track below.

### Track A — Resend

1. **Verify the domain** in Resend (**Domains → Add Domain**) and add every
   record they show, including the apex `MX` — without it, mail never arrives.
   Enable **sending and receiving** on the domain.

2. **Set the API key** (create it with full access — send + domains + receiving):

   ```bash
   bunx wrangler secret put RESEND_API_KEY
   ```

3. **Deploy, then create the webhook** (the URL must be public):

   ```bash
   bun run deploy
   ```

   In [Resend → Webhooks](https://resend.com/webhooks) add a webhook pointing to
   `https://<your-worker-url>/api/webhooks/resend` with the events
   `email.received`, `email.sent`, `email.delivered`, `email.bounced`,
   `email.complained`, `email.delivery_delayed`, `email.failed`.

4. **Save the signing secret** (shown once) and redeploy:

   ```bash
   bunx wrangler secret put RESEND_WEBHOOK_SECRET
   bun run deploy
   ```

While testing, a DMARC record on `_dmarc` is recommended:
`v=DMARC1; p=none; rua=mailto:you@yourdomain.com; pct=100; adkim=s; aspf=s`
(tighten to `p=quarantine` later).

### Track B — Cloudflare Email Service

The zone must use **Cloudflare DNS**.

1. **Onboard the domain** for both
   [Email Sending](https://dash.cloudflare.com/?to=/:account/email-service/sending)
   and [Email Routing](https://dash.cloudflare.com/?to=/:account/email-service/routing)
   in the dashboard, or with Wrangler 4.123+:

   ```bash
   bunx wrangler email sending enable yourdomain.com
   bunx wrangler email routing enable yourdomain.com
   ```

2. **Route inbound mail to the Worker.** In the Email Routing dashboard, enable
   **Catch-all** with the action **Send to a Worker** → this app. The catch-all
   is what lets users create arbitrary addresses in Settings. (This step is
   dashboard-only — the CLI can't set a Worker as the catch-all action.)

3. **Configure the Worker** in `wrangler.jsonc` and deploy:

   ```jsonc
   "vars": {
     "EMAIL_PROVIDER": "cloudflare",
     "CLOUDFLARE_MAIL_DOMAINS": "yourdomain.com" // comma-separate multiple domains
   }
   ```

   ```bash
   bun run deploy
   ```

Inbound mail only works on a **deployed** Worker (or `bun run preview`) —
`vite dev` never runs the `email()` handler.

## Self-host on a VPS

The same code also builds as a plain server. It keeps everything in one folder:
a SQLite database and the attachments. You need Docker, a domain, and an SMTP
relay (or a local Postfix) to send with.

```bash
git clone https://github.com/MHibriziF/zimail && cd zimail
cp zimail.env.example zimail.env   # set ORIGIN, the SMTP_* settings, INBOUND_WEBHOOK_SECRET
docker compose --profile tls up -d # the app, plus Caddy with HTTPS for ZIMAIL_DOMAIN
```

Leave out `--profile tls` to run only the app on port 3000 behind your own proxy.
Then open the site and create the first account, as on Cloudflare.

- **Data** lives in the `zimail-data` volume (`/data/zimail.db` and
  `/data/blobs/`). Back up that one volume.
- **Upgrades:** `git pull && docker compose up -d --build`. Migrations run on
  start, as the Worker runs them on Cloudflare.
- **Scheduled send, booking reminders and calendar feeds** run in the server
  every minute, as the cron trigger does on Workers.
- **Receiving:** point your MX at a server that posts to the inbound webhook
  (see [Choosing a mail provider](#choosing-a-mail-provider)).
- **AI** is off unless you set `AI_PROVIDER`: `openai` with `AI_BASE_URL` and
  `AI_MODEL` for a local Ollama or llama.cpp, or `workers-ai-rest` for the free
  Workers AI allowance. Mail goes only to the endpoint you configure.

Without Docker: `bun install && bun run build:node`, then
`DATA_DIR=./data ORIGIN=https://… bun run start:node` with the same settings in
the environment. It runs on Bun, which has `node:sqlite` and `HTMLRewriter`
built in.

## First run

1. Open the deployed URL.
2. Visit `/setup` — pick a domain and create the admin account (name,
   address, password). That address is both the inbox and the login.
3. Later users claim addresses through `/onboarding`.

Send yourself a message from another account — it should land within seconds.

### Desktop notifications (optional)

Zimail can push-notify users about new mail even with no tab open:

```bash
bunx web-push generate-vapid-keys
bunx wrangler secret put VAPID_PUBLIC_KEY
bunx wrangler secret put VAPID_PRIVATE_KEY
bunx wrangler secret put VAPID_SUBJECT   # e.g. mailto:admin@example.com
bun run deploy
```

Users opt in under **Settings → Desktop notifications**. Don't rotate the key
pair after users subscribe, or they'll have to re-enable.

Skip this and notifications just don't show up — nothing else depends on it.
A Deploy-button install sets them the same way afterwards, or in the dashboard
under **Workers → your Worker → Settings → Variables and Secrets**. The button
doesn't ask for them, because it can't mark a field optional.

### Telegram notifications (optional)

Every inbound message can also ping a Telegram chat — useful for a mailbox you
watch from your phone without installing anything:

```bash
bunx wrangler secret put TELEGRAM_BOT_TOKEN   # from @BotFather
bunx wrangler secret put TELEGRAM_CHAT_ID     # from @userinfobot; negative for groups
bun run deploy
```

If the chat is a forum supergroup, add `TELEGRAM_THREAD_ID` for the topic to
post into — without it Telegram puts the message in General. Add `APP_URL` to
`vars` in `wrangler.jsonc` to link your install from each notification. Both secrets are required — leave either unset and notifications
stay off. This works on both provider tracks, and mail that matched no mailbox
is announced too, so a missing route is visible instead of silent.

Each message arrives as a single rich message — subject, sender, the body in
an expandable quote, every attachment inline with its size, and a link straight
to the conversation. That needs Bot API 10.1; against an older API the call
fails and the notification falls back to a text card followed by the files.

Delivery is fire-and-forget: a Telegram outage is logged and ignored rather
than failing the inbound handler, which the provider would then retry.

### Video meetings (optional)

Zimail can start LiveKit video calls from **Compose** or the **Meetings**
view — guests join from the shared link with no account, with a camera/mic
preview, screen sharing, a participants list, and chat.

1. Create a project at [LiveKit Cloud](https://cloud.livekit.io) and copy its
   API key, API secret, and `wss://` URL from **Settings → Keys**.
2. Set them as Worker secrets:

```bash
bunx wrangler secret put LIVEKIT_API_KEY
bunx wrangler secret put LIVEKIT_API_SECRET
bunx wrangler secret put LIVEKIT_URL
```

Skip this and meetings just don't show up — nothing else depends on it. A
Deploy-button install sets them the same way afterwards, or in the dashboard
under **Workers → your Worker → Settings → Variables and Secrets**.

#### Recording a meeting

The record button in the call bar records **in the browser** and saves a
`.webm` (or `.mp4`) to your downloads — nothing is uploaded, and there is no
per-minute LiveKit Egress bill.

- **Record the meeting** (host only) — draws everyone's camera, any shared
  screen and a name label onto a clean 1280×720 frame, with everyone's voice
  mixed in. The call's own buttons and panels are not in it. Your tab has to
  stay open, but it can be in the background.
- **Record my view** (anyone) — records exactly what your screen shows, for your
  own notes. The browser asks which screen or tab to capture.

Everyone in the call sees who is recording and which kind. *Record my view*
needs screen capture, which phone browsers don't offer, so on a phone only the
host's *Record the meeting* is available — and only where the browser supports
`MediaRecorder`.

#### Captions and transcript

The host turns captions on for a meeting under **Settings → Captions and
transcript** in the call. Then anyone can press **CC** for live captions, or
open the **Transcript** panel to read the whole call so far and download it as
`.txt` or `.vtt` subtitles. The download is also offered on the *You left the
meeting* screen, and a rejoin carries the transcript on.

Each person's browser transcribes only their own mic, and only while they
speak and someone has captions or the transcript open, on
[Workers AI](#ai-assistant) (Whisper). So under **Language** in the transcript
panel, everyone picks the language *they* speak, and their speech is
transcribed as exactly that; **Detect automatically** lets Whisper guess, which
can slip into another language on a word or two. Speech never goes anywhere but
your own Cloudflare account.

Words show up greyed while someone is still talking, about two to three
seconds behind them, and settle into the finished line when they pause. Only
finished lines go into the transcript and its downloads.

Captions share the free daily AI allowance. Whisper bills about 47 neurons a
minute of audio, and the words-so-far updates send the same speech several
times, so a minute of talk costs roughly 100–140 neurons: about an hour and a
quarter to an hour and a half of captioned talk a day if nothing else uses it.
When it runs out, captions pause for everyone until the next day.

## Calendar

*Added by this fork.*

**Calendar** in the sidebar opens a month grid (or an agenda list) in your
[time zone](#what-this-fork-adds). Click a day to see it, double-click to add an
event, and click an event to edit it. The sidebar's **Coming up** list shows
today's and tomorrow's events so they're in view while you read mail. Both
interfaces, and all five languages.

### Other calendars

Busy time in another calendar should count here too — so a Google meeting
blocks a reservation slot. **Calendar → Other calendars → Add calendar** takes a
calendar's **iCal address**; Zimail reads it (nothing is ever sent to it) and
re-syncs every 6 hours from the [cron trigger](#scheduled-send) (Google only
republishes every few hours, so sooner buys nothing), or right away with **Sync
now**.

| Calendar | Where the address is |
| --- | --- |
| Google | Settings → your calendar → **Integrate calendar** → **Secret address in iCal format** |
| Outlook | Settings → Calendar → Shared calendars → **Publish a calendar** → ICS |
| iCloud | Share the calendar as a **Public Calendar** and copy the `webcal://` link |

The secret address works like a password: anyone who has it can read the
calendar. Zimail stores it but only ever shows its host, and **Reset** on
Google's side revokes it.

**Google Workspace accounts** often don't show a secret address — the
organisation's admin has turned off external sharing. Either ask the admin to
allow it (Admin console → Apps → Google Workspace → Calendar → Sharing
settings), or make the calendar public with **See only free/busy (hide
details)** and use its *Public address in iCal format*. That exposes only busy
blocks — no titles, people or places — which is all reservations need.

Recurring events (weekly, monthly, "last Friday", exceptions and moved
instances), time zones including Outlook's Windows names, and all-day events
are handled. Events marked *free* in the source calendar show here but don't
block anything.

### Sharing your calendar

The other way round: **Calendar → Share this calendar → Create link** gives a
private `.ics` address that Google Calendar, Apple Calendar or Outlook can
subscribe to, so your Zimail events show there too (in Google: **Other
calendars → + → From URL**). Choose whether it also carries the
[other calendars](#other-calendars) you pull in here, and whether it shows only
busy times, without titles or details.

The address is shown once and works like a password. **Reset link** makes a new
one and the old one stops working; **Stop sharing** turns it off. Subscribed
apps refresh on their own schedule (Google every few hours to once a day).
Zimail keeps a built copy of the feed and answers an unchanged one with
`304 Not Modified`, so a subscription costs almost nothing.

### Reservation pages

**Calendar → Reservation pages → New page** makes a public link
(`/book/your-link`) where people pick a time and book it — like Calendly, but
yours and free. You choose:

- the **dates** it's open between, the **days** of the week and the **daily hours**;
- the **length** of a slot, a **buffer** around your other events, and the **minimum notice**;
- optionally, **a Zimail meeting room for each booking** (needs [video meetings](#video-meetings-optional)).

A slot is offered only if nothing on your calendar overlaps it — your own
events, earlier bookings and [other calendars](#other-calendars) alike. Guests
see only which times are free, never what fills the rest, and see them in their
own time zone. The server checks the slot again when the booking arrives, so two
people can't take the same time.

Each booking:

- appears on your calendar as *Guest · Page title*, with their email and note;
- emails the guest a **calendar invitation** from your address (you're on Bcc) —
  Gmail, Outlook and Apple Mail show it as an invite to accept, rather than a
  file to import;
- carries the **meeting link** in the email, in the invitation's location and on
  your calendar event, when the page gives rooms.

Cancel a booking from its event on your calendar: the slot opens up again, its
meeting room is closed, and the guest gets a cancellation that takes the event
off their calendar.

A page takes at most 30 bookings a day, and one guest address at most three
upcoming bookings, so the form can't be used to send mail from your domain in
bulk.

## Scheduled send

*Added by this fork.*

A scheduled message is stored unsent in D1 — nothing is handed to the mail
provider until its time comes. A [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
declared in `wrangler.jsonc` runs the Worker every minute and sends whatever is
due:

```jsonc
"triggers": {
  "crons": ["* * * * *"]
}
```

Nothing to configure — `bun run deploy` registers the trigger. Because the app
holds the message rather than the provider, scheduling works on **both**
providers and the send time can be as far out as you like.

A message that the provider rejects is retried on the next two ticks and then
marked failed, with the provider's reason on the message. Recalling one from
the thread view turns it back into a draft, and only works while it is still
waiting — once the sweep has picked it up, it is on its way.

Under `vite dev` the Worker never runs, so the trigger never fires; a page load
sweeps the signed-in user's own due messages instead, which keeps scheduling
testable locally. On a deployed Worker the trigger has already been round and
that check costs one indexed query.

## AI assistant

*Added by this fork.*

Runs on [Workers AI](https://developers.cloudflare.com/workers-ai/), on your own
Cloudflare account. There's no API key and nothing to set up.

- **Write with AI**, in the composer and the reply box. Tell it what the email
  should say, or polish a draft: Improve, Shorter, More formal, Friendlier, Fix
  grammar. It only fills the editor, and **Undo** puts back what was there. It
  never sends.
- **Ask AI**, from Classic's top bar or Zero's sidebar. Ask about your mail and
  calendar in plain words: "the invoice Budi sent last month", "am I free Friday
  afternoon?". Answers link to the messages and events they came from, and
  **History** keeps your conversations to come back to or delete. Ask it to
  set something up ("lunch with Ana Friday at noon") and it prepares the event
  as a card: nothing is saved, and no guest is invited, until you press **Add
  to calendar**.
- **Inbox tabs**, sorted like Gmail's: Primary, Social, Promotions, Updates
  and Forums. [Clef](https://developers.cloudflare.com/workers-ai/models/clef-flash/),
  Cloudflare's own decision model, reads the sender, subject and start of each
  new conversation to pick its tab, so a sign-in code lands in Primary and
  receipts in Updates. Replies follow their conversation, and when you move a
  conversation to another tab, that sender's mail follows it there. Turn tabs
  on or off, or re-sort recent mail, in **Settings → Inbox tabs**.
- **Meeting captions**, transcribed with Whisper while someone in a call has
  them open. See [Captions and transcript](#captions-and-transcript).

**Free:** the Workers Free plan includes 10,000 neurons a day, shared by all of
this: enough for several hundred questions or drafts, with tab sorting taking a
few neurons per new conversation. If that runs out, the assistant pauses and
tabs fall back to simple header rules until the next day, and nothing is
billed.

**Private:** your mail and calendar go only to Workers AI, on the same account
that already stores them, and
[Cloudflare doesn't train on them](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

It's a small, fast model, so an answer can be wrong. Open the linked message or
event to check.

## Development

```bash
cp .dev.vars.example .dev.vars    # fill in the provider you're using
bun install
bun run db:migrate:local
bun run dev
```

| Command           | Purpose                                                  |
| ----------------- | -------------------------------------------------------- |
| `bun run dev`     | Vite dev server (D1/R2 via platformProxy)                |
| `bun run preview` | Production build + `wrangler dev` (Cloudflare inbound)   |
| `bun run check`   | svelte-check                                             |
| `bun run test`    | Unit tests                                               |
| `bun run deploy`  | Build, wrap the Worker with `email()`, deploy            |
| `bun run db:squash` | Fold `migrations/` into one file; the originals move to `migrations/archive/` and half-migrated installs still finish from them |

**Testing inbound with Resend:** webhooks can't reach `localhost`, so tunnel it
(`cloudflared tunnel --url http://localhost:5173`) and point a **throwaway**
webhook at the tunnel — never repoint production.

**Testing inbound with Cloudflare Email:** use `bun run preview` or a deploy.

**Forgot the admin password:**

```bash
bun scripts/reset-admin-password.mjs you@example.com newpassword --local
```

## API access

Any user can mint a long-lived API key under **Settings → API keys** and use it
as a bearer token:

```sh
curl https://your-worker/api/mail \
  -H "Authorization: Bearer qi_live_..." \
  -H "Content-Type: application/json" \
  -d '{"to": "you@example.com", "subject": "hello", "text": "hi"}'
```

`GET /api/mail?view=inbox` lists conversations. Keys are scoped (`mail:read`,
`mail:send`, admin) and only the SHA-256 hash is stored — the raw value is
shown once. Revoking a key takes effect immediately. New keys start with
`qi_live_`; existing `qm_live_` keys keep working after you pull this update.

## CLI and MCP

```bash
curl -fsSL https://raw.githubusercontent.com/MHibriziF/zimail/main/scripts/install.sh | sh
quickinbox login --url https://<your-instance> --token <key from Settings>
quickinbox inbox
quickinbox send --to someone@example.com --subject "Hi" --body "Hello"
```

The same credentials drive an MCP server for Claude, Cursor, and other agents:

```json
{
  "mcpServers": {
    "quickinbox": {
      "command": "quickinbox",
      "args": ["mcp"],
      "env": {
        "QUICKINBOX_URL": "https://mail.example.com",
        "QUICKINBOX_TOKEN": "qi_live_…"
      }
    }
  }
}
```

`quickinbox` is the launcher from the install script (`~/.local/bin/quickinbox`).
`quickmail` is the same binary. Login once, or set `QUICKINBOX_URL` and
`QUICKINBOX_TOKEN` as above (`QUICKMAIL_URL` / `QUICKMAIL_TOKEN` still work).

Tools: `list_threads`, `get_thread`, `search_mail`, `send_message`, `reply`,
`list_attachments`.

### Taking your mail with you

```bash
quickinbox export ~/zimail-export
```

writes every folder (Inbox, Sent, Archive, Spam, Trash, Drafts) and every label
as an MBOX file, which Thunderbird, Apple Mail and most mail apps can import.
Read and starred are kept. Zimail stores each message's parts rather than the
message exactly as it arrived, so the export rebuilds them: `Received` and DKIM
headers are not included, and `Date` is when Zimail received the message. A key
with `mail:read` is enough, and nothing is marked read.

## How inbound routing works

Both providers accept every address on a connected domain. The app then routes:

1. Exact match in `addresses` → that user
2. Else the domain's catch-all owner (admin) → that user
3. Else stored as unrouted and listed in the admin view

## Project structure

```
src/
  worker.ts          SvelteKit fetch + Cloudflare email() inbound + scheduled() send and calendar sync
  routes/            inbox, compose, drafts, settings, admin, setup
  lib/
    components/      sidebar, mailbox, composer, thread view
    server/          providers, inbound, D1, auth, calendar, calendar feeds, reservations, ai
    calendar/        event rules, month grid, iCal parser, reservation slots
scripts/
  setup.sh / setup.mjs         first-run wizard
  wrap-cloudflare-worker.mjs   attach email() after the SvelteKit build
cli/                 quickinbox CLI + MCP server
migrations/          D1 schema, applied in order
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `wrangler email sending enable` → 404 | Wrangler too old — upgrade to 4.123+ |
| Mail never arrives (Resend) | `dig MX yourdomain.com` must point at Resend; enable receiving on the domain |
| Mail never arrives (Cloudflare) | Apex MX must be Cloudflare Routing, catch-all must target this Worker, `EMAIL_PROVIDER=cloudflare`, Worker must be deployed |
| Webhook 401 | `RESEND_WEBHOOK_SECRET` mismatch — secrets are shown once; recreate the webhook |
| Webhook 500 | `bunx wrangler tail` |
| Attachments missing | The Worker's `ATTACHMENTS` binding must point at the bucket that holds them: check **Workers → your Worker → Bindings** |
| A `wrangler d1 … DB --remote` command can't find the database | Use the database's name instead of `DB`, e.g. `wrangler d1 execute <name> --remote` (Cloudflare dashboard → D1). A new install's database is `<worker>-db`, which `DB` finds by itself. |
| Setup shows no Cloudflare domains | Set `CLOUDFLARE_MAIL_DOMAINS` and `EMAIL_PROVIDER=cloudflare`, restart the dev server |
| "The calendar address was refused" | Google answers 404 for a `/public/` address unless the calendar is public — use the **secret** address, or see [Workspace accounts](#other-calendars) |
| Other calendar stuck at its last sync | Google republishes its iCal feed every few hours; **Sync now** fetches what it currently offers |
| "Meeting room" option greyed out | Set the three `LIVEKIT_*` secrets from [Video meetings](#video-meetings-optional) |
| `wrangler d1 export` refuses the database (virtual tables) | Mail search uses an FTS5 index, and D1 can't export one. Remove it together with its triggers (on their own they would stop new mail from being stored): `wrangler d1 execute <name> --remote --command "DROP TRIGGER emails_fts_insert; DROP TRIGGER emails_fts_update; DROP TRIGGER emails_fts_delete; DROP TABLE emails_fts; DROP TABLE search_index_state;"`. Export, then put it back with `wrangler d1 execute <name> --remote --file migrations/0061_mail_search_index.sql`. Search uses the slower scan until the cron has re-indexed your mail, about 4,300 messages a day. |

## License

[MIT](LICENSE.md) — use it, modify it, ship it, commercially or not.
Copyright © 2026 Irasubiza Divin Prince, original author of
[quickinbox](https://github.com/DivinPrince/quickinbox), from which this fork
descends and under whose licence it is redistributed.
