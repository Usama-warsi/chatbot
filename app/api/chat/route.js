import { after } from "next/server";
import { matchQuickReply, readBot, webhookURL } from "../../../lib/bots";
import {
    broadcast, chatAction, chatResult, companyTopic, conversationTopic, database, errorResponse, fail, json,
    messageFields, originOf, readJson, uuid, visitorKey
} from "../../../lib/server";
import { countCachedReply, findCachedReply, saveCachedReply } from "../../../lib/reply-cache";
import { recordVisitor } from "../../../lib/visitors";

export const maxDuration = 120;

function cors(request, bot) {
    const origin = request.headers.get("origin");
    if (!origin) return { Vary: "Origin" };
    if (origin !== originOf(request) && !bot.origins.includes(origin)) fail(403, "Website origin is not configured.");
    return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

function announce(bot, key, conversation, kind) {
    return broadcast([
        { topic: companyTopic(bot.company.realtime_key), event: "conversation", payload: { id: conversation, bot: bot.id, kind } },
        { topic: conversationTopic(key), event: "update", payload: {} }
    ]);
}

async function reply(conversation, fields, site, bot, key) {
    const args = { conversation_id: conversation, message_id: fields.message_id };
    const canned = matchQuickReply(bot, fields.content);
    const cached = canned || await findCachedReply(bot, fields.content).catch(error => {
        console.error("Reply cache lookup failed:", error.code || error.message);
        return null;
    });
    if (cached) {
        const { saved } = await chatAction("ai_reply", { ...args, content: cached.answer });
        if (!canned && saved) await countCachedReply(cached).catch(() => {});
        await announce(bot, key, conversation, "ai");
        return;
    }
    let history = [];
    let output;
    try {
        const { data: context, error } = await database().rpc("support_ai_context", args);
        if (error) throw error;
        if (!context.allowed) return;
        history = context.history;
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
        await announce(bot, key, conversation, "ai");
        return;
    }
    const { saved } = await chatAction("ai_reply", { ...args, content: output.slice(0, 16000) });
    await announce(bot, key, conversation, "ai");
    if (saved) await saveCachedReply(bot, fields.content, output.slice(0, 16000), history)
        .catch(error => console.error("Reply cache save failed:", error.code || error.message));
}

export async function OPTIONS(request) {
    try {
        const bot = await readBot(new URL(request.url).searchParams.get("bot"));
        return new Response(null, { status: 204, headers: {
            ...cors(request, bot), "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Chat-Session, X-Chat-Meta"
        } });
    } catch (error) {
        return errorResponse(error);
    }
}

async function rate(bot, key, body) {
    if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) fail(400, "Choose a rating from 1 to 5.");
    const { data, error } = await database().from("support_conversations").update({ rating: body.rating })
        .eq("visitor_key", key).eq("bot_id", bot.id).eq("status", "closed").select("id").maybeSingle();
    if (error) throw error;
    if (!data) fail(409, "You can rate the chat after it is closed.");
    await announce(bot, key, data.id, "rating");
}

async function handle(request) {
    let headers;
    try {
        const params = new URL(request.url).searchParams;
        const bot = await readBot(params.get("bot"));
        headers = cors(request, bot);
        if (bot.company.status !== "active") fail(404, "Chat is unavailable.");
        if (request.method === "GET" && params.get("settings") === "1") {
            return json({
                agent: bot.name, greeting: bot.greeting, color: bot.color, icon: bot.avatar, launcher: bot.launcher_icon,
                autoOpen: bot.auto_open ? "always" : false, quickReplies: bot.quick_replies.map(reply => reply.label),
                realtime: { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY }
            }, 200, headers);
        }
        const token = request.headers.get("x-chat-session");
        if (!token || !uuid.test(token)) fail(400, "Invalid visitor session.");
        const key = visitorKey(bot.id + ":" + token.toLowerCase());
        const get = request.method === "GET";
        after(() => recordVisitor(request, bot, key));
        const body = get ? {} : await readJson(request);
        if (!get && body.rating !== undefined) await rate(bot, key, body);
        const fields = get || body.rating !== undefined ? {} : messageFields(body);
        const aiEnabled = Boolean(bot.active_webhook);
        // Quick replies answer from the database, so they work even when the AI webhook is off.
        const useAI = aiEnabled || Boolean(fields.content && matchQuickReply(bot, fields.content));
        const site = new URL(request.headers.get("origin") || originOf(request)).host;
        const action = fields.message_id ? "visitor" : "read_visitor";
        const { data, error } = await database().rpc("support_bot_visitor", {
            bot_id: bot.id, visitor_key: key, ...fields, site_name: site, action, use_ai: useAI
        });
        if (error) throw error;
        const { dispatchId, dispatchSite, ...snapshot } = chatResult(data);
        if (action === "visitor") {
            after(async () => {
                const { data: row } = await database().from("support_conversations").select("id")
                    .eq("visitor_key", key).maybeSingle();
                if (row) await announce(bot, key, row.id, snapshot.revision === 1 ? "new" : "message");
            });
        }
        if (dispatchId) after(() => reply(dispatchId, fields, dispatchSite, bot, key));
        return json({ ...snapshot, aiEnabled, channel: conversationTopic(key) }, get ? 200 : 202, headers);
    } catch (error) {
        return errorResponse(error, headers);
    }
}

export const GET = handle;
export const POST = handle;
