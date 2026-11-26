import { after } from "next/server";
import { readBot, webhookURL } from "../../../lib/bots";
import { chatAction, chatResult, database, errorResponse, fail, json, messageFields, originOf, readJson, uuid, visitorKey } from "../../../lib/server";

export const maxDuration = 120;

function cors(request, bot) {
    const origin = request.headers.get("origin");
    if (!origin) return { Vary: "Origin" };
    if (origin !== originOf(request) && !bot.origins.includes(origin)) fail(403, "Website origin is not configured.");
    return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

async function reply(conversation, fields, site, bot) {
    const args = { conversation_id: conversation, message_id: fields.message_id };
    let output;
    try {
        const { data: context, error } = await database().rpc("support_ai_context", args);
        if (error) throw error;
        if (!context.allowed) return;
        const webhook = bot.webhooks.find(hook => hook.id === bot.active_webhook);
        if (!webhook) throw new Error("No active webhook");
        const endpoint = webhookURL(webhook.url);
        const response = await fetch(endpoint, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(95000),
            headers: {
                "Content-Type": "application/json",
                ...(webhook.token && { Authorization: "Bearer " + webhook.token })
            },
            body: JSON.stringify({
                message: fields.content, sessionId: conversation, domain: site,
                history: context.history,
                prompt: bot.prompt || `Your name is ${bot.name}. Help visitors with their questions.`
            })
        });
        if (!response.ok) throw new Error("Webhook HTTP " + response.status);
        output = (await response.json())?.output?.trim();
        if (!output) throw new Error("Empty webhook output");
    } catch (error) {
        console.error("AI reply failed:", error.code || error.message);
        await chatAction("ai_error", { ...args, content: "The AI couldn't reply. Please try again or wait for support." });
        return;
    }
    await chatAction("ai_reply", { ...args, content: output.slice(0, 16000) });
}

export async function OPTIONS(request) {
    try {
        const bot = await readBot(new URL(request.url).searchParams.get("bot"));
        return new Response(null, { status: 204, headers: {
            ...cors(request, bot), "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Chat-Session"
        } });
    } catch (error) {
        return errorResponse(error);
    }
}

async function handle(request) {
    let headers;
    try {
        const params = new URL(request.url).searchParams;
        const bot = await readBot(params.get("bot"));
        headers = cors(request, bot);
        if (request.method === "GET" && params.get("settings") === "1") {
            return json({ agent: bot.name, greeting: bot.greeting, color: bot.color, icon: bot.avatar }, 200, headers);
        }
        const token = request.headers.get("x-chat-session");
        if (!token || !uuid.test(token)) fail(400, "Invalid visitor session.");
        const key = { bot_id: bot.id, visitor_key: visitorKey(bot.id + ":" + token.toLowerCase()) };
        const get = request.method === "GET";
        const aiEnabled = Boolean(bot.active_webhook);
        const fields = get ? {} : messageFields(await readJson(request));
        const site = new URL(request.headers.get("origin") || originOf(request)).host;
        const { data, error } = await database().rpc("support_bot_visitor", {
            ...key, ...fields, site_name: site, action: get ? "read_visitor" : "visitor", use_ai: aiEnabled
        });
        if (error) throw error;
        const { dispatchId, dispatchSite, ...snapshot } = chatResult(data);
        if (dispatchId) after(() => reply(dispatchId, fields, dispatchSite, bot));
        return json({ ...snapshot, aiEnabled }, get ? 200 : 202, headers);
    } catch (error) {
        return errorResponse(error, headers);
    }
}

export const GET = handle;
export const POST = handle;
