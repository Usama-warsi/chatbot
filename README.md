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

1. In your hosted Supabase project, apply [the inbox migration](supabase/migrations/202611250001_support_inbox.sql) and then [the AI context migration](supabase/migrations/202611250002_chat_context.sql) using the SQL Editor or Supabase CLI. Apply only migrations your project has yet to run.
2. Under **Authentication → Email Templates**, put `{{ .Token }}` in the **Magic Link** email body and remove `{{ .ConfirmationURL }}`. For example, use `<p>Your support sign-in code is <strong>{{ .Token }}</strong>.</p>`. The code enables the email entry and verification flow. Configure custom SMTP to deliver OTPs to staff outside your Supabase organization. [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
3. Create each staff account under **Authentication → Users** and include its email in the comma-separated `SUPPORT_AGENT_EMAILS` setting. Sign-in uses existing, confirmed Supabase Auth accounts. The inbox and its API check staff access on every protected request.
4. Import [the managed workflow](Managed-Support-Chatbot.json) in n8n and select the OpenRouter credential. On the Webhook node, set up a Header Auth credential with header name `Authorization` and value `Bearer YOUR_TOKEN`. Publish it and copy the production webhook URL.
5. Copy `.env.example` to `.env.local`. Set your Supabase project URL, publishable key (or legacy anon key), secret key (or legacy service-role key), staff allowlist, the new n8n production webhook URL, and `N8N_WEBHOOK_TOKEN` (the token without the `Bearer` prefix). Use your public HTTPS URL for `APP_ORIGIN` when deploying.
6. From this directory, use Node.js 20.20 or newer and start the app.

```powershell
Copy-Item .env.example .env.local
# Fill in .env.local first.
npm ci
npm run dev
```

Open [the visitor demo](http://localhost:3000/) and send a message. Open [the support inbox](http://localhost:3000/support) and sign in with your email and code. Select the conversation and click **Join conversation**. New visitor messages go to the inbox and your replies appear in the widget within about two seconds. **Return to AI** enables n8n for new messages. The database discards replies from AI requests that lost ownership during handoff.

For an external website, serve the widget from the Next.js app and add the embedding site's exact origin to `CHAT_ORIGINS` (comma-separated for multiple sites).

```html
<script src="https://chat.example.com/chatbot.js"
        data-support-backend="https://chat.example.com"
        data-agent="Eric"></script>
```

In managed mode, the Supabase transcript doubles as AI memory. Next.js sends up to 16 prior visitor, AI and support-agent messages as `history` alongside the latest message. This gives AI the agent's prior replies when it resumes a chat. The managed workflow returns a JSON object with a string `output`. Set AI instructions and the optional site-data endpoint with `CHAT_PROMPT` and `CHAT_SITE_DATA_URL`. These settings apply to all managed sites. Embeds configured with only `backend` use the original direct-to-n8n integration.

Run `npm run build` and `npm start` for production, or deploy to a Next.js host that supports Route Handlers and `after()`. Allow a function duration of at least 120 seconds for `/api/chat`. The widget allows one pending AI request per conversation. Human-mode messages can be sent independently. Supabase retains transcripts and handoff state across restarts. A server restart can interrupt an AI request. Its pending state expires after roughly two minutes.
