# Cynn Chat

Website chat widget and Next.js support inbox with Supabase email OTP, human handoff, and n8n AI replies. Start with the [Next.js support inbox](#nextjs-support-inbox) setup to enable these features.

## Direct n8n widget

```html
<script>
  window.AIChatConfig = {
    agent: "Eric",
    color: "#FF4001",
    prompt: "What the bot should know about this website...",
    apiUrl: ""        // optional: URL of this website's data API
  };
</script>
<script src="https://cdn.jsdelivr.net/gh/Usama-warsi/cynn-chat@main/chatbot.js"></script>
```

Or start it yourself:

```html
<script src="https://cdn.jsdelivr.net/gh/Usama-warsi/cynn-chat@main/chatbot.js" data-auto="false"></script>
<script>
  AIChat.init({ agent: "Eric", color: "#7c3aed", prompt: "..." });
</script>
```

### Options

| Option      | Meaning                                         |
|-------------|-------------------------------------------------|
| `agent`     | Bot name (default: Eric)                        |
| `color`     | Widget colour                                   |
| `prompt`    | What the bot should know about the website      |
| `apiUrl`    | Optional API URL with the website's data        |
| `icon`      | Avatar image URL                                |
| `poweredBy` | "Powered by ..." text                           |
| `poweredByUrl` | Link for the "Powered by" text (http/https)  |
| `domain`    | Defaults to the current site                    |
| `backend`   | n8n webhook URL                                 |
| `supportBackend` | Base URL of the Next.js support server     |

## n8n

For direct mode, import `Multi-Site-Chatbot.json`, choose the OpenRouter credential, and publish the workflow. Set `backend` to your published webhook URL.

## Next.js support inbox

Cynn Chat is a multi-company live chat platform:

- **Platform admins** (emails in `SUPPORT_ADMIN_EMAILS`) open `/admin` to create, rename and suspend companies and invite each company's owner.
- **Companies** have staff with three roles. **Owners** manage everything, including other owners. **Admins** manage chatbots, team members (except owners) and saved replies. **Agents** answer chats for the chatbots assigned to them.
- **Inbox** (`/dashboard`): Open, Mine, Unassigned, Closed and All views, search across messages and visitor names, unread markers, join / hand back to AI, close / reopen, assignment, tags, internal notes, saved replies (type `/` in the composer), and visitor ratings.
- **Live visitors**: everyone currently on a site running the widget, with IP, approximate location, device, browser, current page and referrer, even before they start a chat.
- **Realtime**: the server publishes Supabase Realtime broadcasts on every change. The dashboard and widget update instantly, show visitor and agent typing, and fall back to slow polling if the socket drops. The dashboard plays a sound and shows a desktop notification for new chats, new messages and arriving visitors.

### Setup

1. Apply the files in [`supabase/migrations`](supabase/migrations) in filename order. Apply only migrations your project has yet to run. `202611280001_companies_workspace.sql` moves existing chatbots and their members into a "Cynn Studios" company (members become agents).
2. In Supabase Auth, configure email templates to show `{{ .Token }}`. Cynn Chat signs in with the code, not the link. If the Supabase project is shared with other apps, link to `{{ .RedirectTo }}` instead of `{{ .SiteURL }}` and add `https://YOUR-CHAT-DOMAIN/**` to the Auth redirect allow list (`ADDITIONAL_REDIRECT_URLS` on self-hosted). Configure SMTP for invitation and login email delivery. [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
3. Set `SUPPORT_ADMIN_EMAILS` to the comma-separated platform administrators. Sign in at `/` and create companies under **Platform admin**.
4. Import [the managed workflow](Managed-Support-Chatbot.json) in n8n and select the OpenRouter credential. Set up a Header Auth credential with name `Authorization` and value `Bearer YOUR_TOKEN`. Publish the workflow and copy its production webhook URL. Each additional workflow needs its own production webhook path.
5. Copy `.env.example` to `.env.local`. Set `APP_ORIGIN`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_CHATBOT_JWT`, and `SUPPORT_ADMIN_EMAILS`. In `CHAT_WEBHOOK_ORIGINS`, list trusted n8n HTTPS origins separated by commas.
6. From this directory, use Node.js 20.20 or newer and start the app.

```powershell
Copy-Item .env.example .env.local
# Fill in .env.local first.
npm ci
npm run dev
```

Open [the app](http://localhost:3004/) and sign in. If the same checkout also has a production `APP_ORIGIN`, set `APP_ORIGIN=http://localhost:3004` in `.env.development.local` for local development. Under **Chatbots**, set the name, color, greeting, headshot and website origins, copy the embed code, and configure AI instructions and n8n webhooks. Paste webhook tokens without a `Bearer` prefix. Under **Team**, invite staff; agents only see the chatbots you tick. Under **My profile**, each teammate sets the name and photo visitors see.

Use **Visitor preview** to open `/demo` with the widget. Send a message, then select it in the **Inbox** and click **Join chat**. AI replies that finish after a human takes over are discarded. When an agent closes a chat, the visitor can rate it; a new visitor message reopens it.

Visitor location comes from the `CF-IPCountry` header when present and otherwise from a lookup at `get.geojs.io`, cached in memory. Put the app behind a proxy that sets `X-Real-IP` or `X-Forwarded-For`.

### Chatbot database token

On your Supabase host, sign a JWT with the signing key trusted by PostgREST. For a self-hosted legacy HS256 setup, use the existing `JWT_SECRET` and claims such as `{"role":"chatbot_api","aud":"authenticated","exp":<Unix expiry in seconds>}`. Store the signed token in the Next.js server's `SUPABASE_CHATBOT_JWT` and replace it before expiry. Keep the signing secret on the Supabase host. The Next.js app sends the project's publishable key in `apikey` and the scoped token in `Authorization`. Staff sessions are handled separately by Supabase Auth. [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)

For an external website, add its exact origin under **Widget** and use **Copy code** to get that chatbot's embed script.

```html
<script src="https://chat.example.com/chatbot.js?id=YOUR_CHATBOT_ID" async></script>
```

The same code works in a Google Tag Manager Custom HTML tag. Tag managers drop `data-*` attributes from script tags, so older embeds that use `data-chatbot-id` should switch to the `?id=` form there.

In managed mode, the chatbot's **Live website data** URL (AI & webhooks) is sent as `apiUrl`, which the workflow's Get Site Data tool reads. It must be a public HTTPS address that returns JSON; **Test** checks it. Apply `202612020003_site_data_api.sql` first. In managed mode, the Supabase transcript doubles as AI memory. Next.js sends up to 16 prior visitor, AI and support-agent messages as `history` alongside the latest message and the selected chatbot's instructions. The managed workflow returns a JSON object with a string `output`. Embeds configured with only `backend` use the original direct-to-n8n integration.

Quick replies (chatbot settings → AI & webhooks) appear as buttons in the widget. A message that equals a button's text or a keyword, or a message of up to six words that contains a keyword, gets the saved answer straight from the database without calling n8n. This also works when AI is disabled. Turn on **Open the chat automatically on every page load** under Widget & embed to open the chat on each page load. Otherwise it opens only on a visitor's first visit.

With **Save AI answers and reuse them for repeated questions** on (the default), each AI answer to a standalone question is saved. A later question with the same meaningful words (ignoring order, filler words and plurals, in English and Roman Urdu) gets the saved answer without calling n8n. Saved answers expire after 30 days, are cleared when the AI instructions change, and can be reviewed or deleted under **Saved AI answers**.

**Proactive messages** (Widget & embed) replace the welcome message. The first appears when the page loads and each next one the set number of seconds after the previous, counted across page loads, until the visitor replies. They come from the dashboard text, not the AI. The greeting and the proactive messages a visitor saw are saved in the transcript, at the time they were shown, when the visitor sends their first message. Visitors who never reply do not create a chat. When AI instructions are saved with an active webhook, the AI writes five proactive messages from them (one webhook request). Messages an admin added or edited are kept. **Generate from AI instructions** rewrites them on demand. Apply `202612020001_proactive_messages.sql` before deploying this version.

**Visitors → Last 30 days** lists everyone who opened a page with the chat, with location, device, visit count and a link to their chat. **View pages** shows each page they opened and roughly how long they stayed. A page is logged when the visitor opens a different page or returns after 30 minutes, not on every chat poll. Apply `202612020002_visitor_history.sql` before deploying this version.

**Import & export** (chatbot settings) downloads the settings and the chats as separate JSON files. Settings files leave out webhook tokens. Importing a settings file into another chatbot copies its appearance, welcome and proactive messages, AI instructions, quick replies and icons, and keeps that chatbot's name, website origins and webhooks. Deleting a chatbot opens a confirmation that offers both downloads first, since deletion erases its chats, visitors and settings for good.

On a VPS, run `npm run prod` to install locked dependencies, build, and start the app. If dependencies are installed, use `npm run build` followed by `npm start`. Point your reverse proxy at `127.0.0.1:3004`. Both development and production startup stop existing TCP listeners on port 3004, so reserve that port for Cynn Chat.

On a Next.js host, use Route Handlers and `after()` support and allow a function duration of at least 120 seconds for `/api/chat`. The widget allows one pending AI request per conversation. Human-mode messages can be sent independently. Supabase retains transcripts and handoff state across restarts. A server restart can interrupt an AI request. Its pending state expires after roughly two minutes.
