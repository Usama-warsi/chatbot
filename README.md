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

1. Apply the files in [`supabase/migrations`](supabase/migrations) in filename order. The database stores chatbot settings, account assignments and conversations. Apply only migrations your project has yet to run.
2. In Supabase Auth, configure email templates to include `{{ .Token }}` and a link to your Cynn Chat `/support` page. Use the **Magic Link** template for returning users and **Confirm signup** for new users when confirmation is enabled. Configure SMTP for invitation and login email delivery. [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
3. Create the initial admin in **Authentication → Users**. Set the comma-separated `SUPPORT_ADMIN_EMAILS` to the platform administrators only. The dashboard sends a code when an admin invites a user. If your shared Supabase disables new signups, provision the invited email in Auth first. Cynn Chat checks chatbot membership on protected requests.
4. Import [the managed workflow](Managed-Support-Chatbot.json) in n8n and select the OpenRouter credential. Set up a Header Auth credential with name `Authorization` and value `Bearer YOUR_TOKEN`. Publish the workflow and copy its production webhook URL. Each additional workflow needs its own production webhook path.
5. Copy `.env.example` to `.env.local`. Set `APP_ORIGIN`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_CHATBOT_JWT`, and `SUPPORT_ADMIN_EMAILS`. In `CHAT_WEBHOOK_ORIGINS`, list trusted n8n HTTPS origins separated by commas. Users can save production `/webhook/` URLs on those origins from the dashboard.
6. From this directory, use Node.js 20.20 or newer and start the app.

```powershell
Copy-Item .env.example .env.local
# Fill in .env.local first.
npm ci
npm run dev
```

Open [the dashboard](http://localhost:3004/support), sign in as an admin, and create a chatbot. If the same checkout also has a production `APP_ORIGIN`, set `APP_ORIGIN=http://localhost:3004` in `.env.development.local` for local development. Use **Widget** for the name, color, greeting, and website origins. In **AI & webhooks**, enter AI instructions, add n8n production webhooks, and choose which one is active. Paste the token without a `Bearer` prefix. Use **Team access** to email an invitation code. Invitees enter their email on the sign-in screen and click **I already have a code**. Their dashboard shows only chatbots assigned to them.

Open **Visitor preview** from the dashboard header. Send a message, open **Inbox**, select the conversation, and click **Join conversation**. Replies appear in the widget within about two seconds. **Return to AI** resumes the selected webhook. AI replies that finish after a human takes over are discarded. Admins can view pre-migration history under **Legacy conversations**.

Set the assistant headshot under **Widget**. Under **Agent profile**, each teammate can set their own public display name and headshot for the selected chatbot. The widget shows these profiles in its join and leave cards, plus typing indicators for the AI and live agent. Apply the `202611270002_chat_presence.sql` migration before deploying these controls.

### Chatbot database token

On your Supabase host, sign a JWT with the signing key trusted by PostgREST. For a self-hosted legacy HS256 setup, use the existing `JWT_SECRET` and claims such as `{"role":"chatbot_api","aud":"authenticated","exp":<Unix expiry in seconds>}`. Store the signed token in the Next.js server's `SUPABASE_CHATBOT_JWT` and replace it before expiry. Keep the signing secret on the Supabase host. The Next.js app sends the project's publishable key in `apikey` and the scoped token in `Authorization`. Staff sessions are handled separately by Supabase Auth. [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)

For an external website, add its exact origin under **Widget** and use **Copy code** to get that chatbot's embed script.

```html
<script src="https://chat.example.com/chatbot.js"
        data-chatbot-id="YOUR_CHATBOT_ID"></script>
```

In managed mode, the Supabase transcript doubles as AI memory. Next.js sends up to 16 prior visitor, AI and support-agent messages as `history` alongside the latest message and the selected chatbot's instructions. The managed workflow returns a JSON object with a string `output`. Embeds configured with only `backend` use the original direct-to-n8n integration.

On a VPS, run `npm run prod` to install locked dependencies, build, and start the app. If dependencies are installed, use `npm run build` followed by `npm start`. Point your reverse proxy at `127.0.0.1:3004`. Both development and production startup stop existing TCP listeners on port 3004, so reserve that port for Cynn Chat.

On a Next.js host, use Route Handlers and `after()` support and allow a function duration of at least 120 seconds for `/api/chat`. The widget allows one pending AI request per conversation. Human-mode messages can be sent independently. Supabase retains transcripts and handoff state across restarts. A server restart can interrupt an AI request. Its pending state expires after roughly two minutes.
