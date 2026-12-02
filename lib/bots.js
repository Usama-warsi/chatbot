import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { database, fail, requireCompany, text, uuid } from "./server";

export async function readBot(id) {
    if (!id || !uuid.test(id)) fail(404, "Chatbot not found.");
    const { data, error } = await database().from("support_bots")
        .select("*, company:support_companies(id,status,realtime_key)").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Chatbot not found.");
    return data;
}

// Owners and admins reach every chatbot in their company; agents only the ones assigned to them.
export async function requireBot(user, id) {
    const bot = await readBot(id);
    const company = requireCompany(user, bot.company_id);
    if (company.role === "agent") {
        const { data, error } = await database().from("support_bot_members").select("bot_id")
            .eq("bot_id", id).eq("email", user.email).maybeSingle();
        if (error) throw error;
        if (!data) fail(404, "Chatbot not found.");
    }
    return { bot, company };
}

export async function listBots(user, companyId) {
    const company = requireCompany(user, companyId);
    const db = database();
    const query = db.from("support_bots").select("id,name,color,avatar,active_webhook").eq("company_id", company.id).order("name");
    if (company.role === "agent") {
        const { data, error } = await db.from("support_bot_members").select("bot_id").eq("email", user.email);
        if (error) throw error;
        if (!data.length) return [];
        query.in("id", data.map(member => member.bot_id));
    }
    const { data, error } = await query;
    if (error) throw error;
    return data.map(({ active_webhook, ...bot }) => ({ ...bot, aiEnabled: Boolean(active_webhook) }));
}

export function botName(value) {
    return text(value, 80, "Chatbot name", true);
}

export function avatarImage(value) {
    if (!value) return "";
    if (typeof value !== "string" || value.length > 32000 ||
        !/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
        fail(400, "Choose a valid headshot image.");
    }
    return value;
}

export async function agentProfile(botId, email) {
    const { data, error } = await database().from("support_agent_profiles").select("display_name,avatar")
        .eq("bot_id", botId).eq("email", email).maybeSingle();
    if (error) throw error;
    return { name: data?.display_name || "", avatar: data?.avatar || "" };
}

export async function saveAgentProfile(botIds, email, body) {
    const profile = { name: text(body.name, 80, "Display name", true), avatar: avatarImage(body.avatar) };
    if (!botIds.length) return profile;
    const { error } = await database().from("support_agent_profiles").upsert(botIds.map(bot_id => ({
        bot_id, email, display_name: profile.name, avatar: profile.avatar
    })), { onConflict: "bot_id,email" });
    if (error) throw error;
    return profile;
}

export async function askAI(bot, { message, sessionId, domain = "", history = [], timeout = 95000 }) {
    const webhook = bot.webhooks.find(hook => hook.id === bot.active_webhook);
    if (!webhook) throw new Error("No active webhook");
    const response = await fetch(webhookURL(webhook.url), {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
        headers: {
            "Content-Type": "application/json",
            ...(webhook.token && { Authorization: "Bearer " + webhook.token })
        },
        body: JSON.stringify({
            message, sessionId, domain, history, apiUrl: bot.data_api_url || "",
            prompt: bot.prompt || `Your name is ${bot.name}. Help visitors with their questions.`
        })
    });
    if (!response.ok) throw new Error("Webhook HTTP " + response.status);
    const output = (await response.json())?.output?.trim();
    if (!output) throw new Error("Empty webhook output");
    return output;
}

// Seconds after the previous message; the first message appears when the page loads.
const NUDGE_DELAYS = [0, 10, 10, 20, 20];

// One AI request that returns a JSON array written from the chatbot's instructions.
async function writeList(bot, message, what) {
    let output;
    try {
        output = await askAI(bot, {
            sessionId: randomUUID(), timeout: 60000, message,
            domain: bot.origins[0] ? new URL(bot.origins[0]).host : ""
        });
    } catch (error) {
        console.error("Writing " + what + " failed:", error.code || error.message);
        fail(502, "The AI could not write the " + what + ". Check the active webhook and try again.");
    }
    try {
        const list = JSON.parse(output.slice(output.indexOf("["), output.lastIndexOf("]") + 1));
        if (Array.isArray(list)) return list;
    } catch {}
    return [];
}

// Quick replies for the visitor's most likely questions, skipping buttons the chatbot already has.
export async function generateQuickReplies(bot) {
    const taken = new Set(bot.quick_replies.map(reply => normalize(reply.label)));
    const list = await writeList(bot, "Write 5 quick reply buttons for the questions visitors to this website are most likely to ask, " +
        "such as services, pricing, contact or how to get started. Base the answers only on your instructions and never invent " +
        "prices, offers or services; if your instructions don't cover something, say how to get in touch instead. For each give " +
        "\"label\": button text of 1 to 3 words, \"keywords\": 3 to 6 lowercase words or short phrases visitors might type, including " +
        "common Roman Urdu ones, and \"answer\": the reply, under 600 characters, in the language of your instructions. " +
        (taken.size ? "Skip these existing buttons: " + bot.quick_replies.map(reply => reply.label).join(", ") + ". " : "") +
        "Reply with only a JSON array of objects with label, keywords and answer.", "quick replies");
    const replies = list.filter(item => item && typeof item.label === "string" && typeof item.answer === "string" &&
        item.label.trim() && item.answer.trim() && !taken.has(normalize(item.label))).map(item => ({
        id: randomUUID(), label: item.label.trim().slice(0, 60), answer: item.answer.trim().slice(0, 4000), auto: true,
        keywords: [...new Set((Array.isArray(item.keywords) ? item.keywords : []).filter(word => typeof word === "string")
            .map(word => normalize(word)).filter(Boolean))].slice(0, 20)
    })).slice(0, 30 - bot.quick_replies.length);
    if (!replies.length) fail(502, "The AI did not return usable quick replies. Try again.");
    return replies;
}

// One AI request that writes the proactive messages from the chatbot's instructions.
export async function generateNudges(bot) {
    const list = await writeList(bot, "Write 5 short proactive chat messages that you send to a website visitor who is browsing but has not written yet. " +
        "Base them only on your instructions. 1: a friendly \"how can we help you?\". 2: briefly introduce the brand. " +
        "3: name the main services. 4: ask which service they need. 5: mention a current offer or discount only if your " +
        "instructions describe one; otherwise invite them to ask for a free quote. Keep each message under 200 characters " +
        "and write them in the language of your instructions. Never invent prices, offers or services. " +
        "Reply with only a JSON array of 5 strings.", "messages");
    const texts = list.filter(item => typeof item === "string" && item.trim())
        .map(item => item.trim().slice(0, 500)).slice(0, NUDGE_DELAYS.length);
    if (texts.length < 3) fail(502, "The AI did not return usable messages. Try again.");
    return texts.map((text, index) => ({ id: randomUUID(), delay: NUDGE_DELAYS[index], text, auto: true }));
}

// Regenerate when the instructions change, unless an admin has written or edited a message.
export function wantsNudges(settings, current) {
    return Boolean(settings.prompt && settings.active_webhook) && settings.prompt !== current.prompt &&
        settings.nudges.every(nudge => nudge.auto);
}

// The website's own data API: public HTTPS only, so neither n8n nor the test below reaches private hosts.
export function dataURL(value) {
    if (!value) return "";
    let url;
    try { url = new URL(value); } catch { fail(400, "Enter a valid data API URL."); }
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password || host === "localhost" || host.endsWith(".localhost") ||
        host.endsWith(".internal") || host.endsWith(".local") || isIP(host)) {
        fail(400, "Use a public HTTPS address for the data API, such as https://example.com/api/services.json.");
    }
    if (url.href.length > 2048) fail(400, "Data API URL is too long.");
    return url.href;
}

// Fetches the data API the way the AI tool would, and reports whether it returns usable JSON.
export async function testDataURL(value) {
    const url = dataURL(value);
    if (!url) fail(400, "Enter the data API URL first.");
    let response;
    try {
        response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000), headers: { Accept: "application/json" } });
    } catch {
        return { ok: false, message: "The address could not be reached or took longer than 10 seconds." };
    }
    if (!response.ok) return { ok: false, message: "The address answered with HTTP " + response.status + "." };
    const text = (await response.text()).slice(0, 1_000_000);
    let data;
    try { data = JSON.parse(text); } catch {
        return { ok: false, message: "The address answered, but not with JSON. The AI tool expects a JSON response." };
    }
    const items = Array.isArray(data) ? data.length : Object.values(data || {}).find(Array.isArray)?.length;
    return {
        ok: true, size: text.length, items: items ?? null,
        message: "Working. The AI can read " + (items != null ? items + " records" : "this JSON") + " (" + Math.ceil(text.length / 1024) + " KB).",
        sample: JSON.stringify(data, null, 2).slice(0, 1200)
    };
}

export function webhookURL(value) {
    let url;
    try { url = new URL(value); } catch { fail(400, "Enter a valid n8n webhook URL."); }
    const allowed = (process.env.CHAT_WEBHOOK_ORIGINS || "").split(",").map(item => item.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.hash || !allowed.includes(url.origin)) {
        fail(400, "This n8n host is not approved. Ask your administrator to enable its HTTPS origin.");
    }
    if (!url.pathname.startsWith("/webhook/")) fail(400, "Use the n8n production webhook URL.");
    if (url.href.length > 2048) fail(400, "Webhook URL is too long.");
    return url.href;
}

function widgetOrigins(value) {
    if (!Array.isArray(value) || value.length > 20) fail(400, "Enter up to 20 website origins.");
    return [...new Set(value.map(item => {
        let site;
        try { site = new URL(item); } catch { fail(400, "Enter a valid website origin."); }
        if (!["https:", "http:"].includes(site.protocol) || site.origin !== item) {
            fail(400, "Enter the website origin, such as https://example.com.");
        }
        return site.origin;
    }))];
}

function quickReplies(value) {
    if (!Array.isArray(value) || value.length > 30) fail(400, "Add up to 30 quick replies.");
    const replies = value.map(item => {
        if (!item || typeof item !== "object") fail(400, "Invalid quick reply.");
        const keywords = typeof item.keywords === "string" ? item.keywords.split(",") : item.keywords || [];
        if (!Array.isArray(keywords)) fail(400, "Invalid quick reply keywords.");
        return {
            id: uuid.test(item.id || "") ? item.id : randomUUID(),
            label: text(item.label, 60, "Quick reply button", true),
            keywords: [...new Set(keywords.map(word => normalize(String(word))).filter(Boolean))].slice(0, 20),
            answer: text(item.answer, 4000, "Quick reply answer", true), auto: item.auto === true
        };
    });
    if (new Set(replies.map(reply => reply.id)).size !== replies.length) fail(400, "Duplicate quick reply.");
    return replies;
}

function nudges(value) {
    if (!Array.isArray(value) || value.length > 10) fail(400, "Add up to 10 proactive messages.");
    const list = value.map(item => {
        if (!item || typeof item !== "object") fail(400, "Invalid proactive message.");
        const delay = Number(item.delay);
        if (!Number.isInteger(delay) || delay < 0 || delay > 3600) fail(400, "Send proactive messages after 0 to 3,600 seconds.");
        return {
            id: uuid.test(item.id || "") ? item.id : randomUUID(), delay,
            text: text(item.text, 500, "Proactive message", true), auto: item.auto === true
        };
    });
    if (new Set(list.map(item => item.id)).size !== list.length) fail(400, "Duplicate proactive message.");
    return list;
}

// The greeting and proactive messages a visitor saw, rebuilt from the bot's own text so a
// visitor can never save their own words as the assistant's.
export function introMessages(bot, intro) {
    if (!Array.isArray(intro)) return null;
    const now = Date.now();
    const seen = new Set();
    const list = intro.slice(0, 11).flatMap(item => {
        const id = item?.id;
        if (typeof id !== "string" || seen.has(id)) return [];
        seen.add(id);
        const text = id === "greeting" ? bot.greeting : bot.nudges.find(nudge => nudge.id === id)?.text;
        if (!text) return [];
        const at = Date.parse(item.at);
        return [{
            text: text.replace(/\{agent\}/g, bot.name),
            at: new Date(at > now - 864e5 && at <= now ? at : now).toISOString()
        }];
    });
    return list.length ? list.sort((a, b) => a.at.localeCompare(b.at)) : null;
}

export function normalize(value) {
    return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// A message matches when it equals a button label or keyword, or is a short message (up to
// six words) containing a keyword. Longer questions still go to the AI.
export function matchQuickReply(bot, message) {
    const words = normalize(message);
    if (!words) return null;
    const short = words.split(" ").length <= 6;
    const padded = " " + words + " ";
    return (bot.quick_replies || []).find(reply => normalize(reply.label) === words ||
        reply.keywords.some(word => word === words || (short && padded.includes(" " + word + " ")))) || null;
}

export function botSettings(body, current) {
    if (!/^#[a-f0-9]{6}$/i.test(body.color)) fail(400, "Choose a valid widget color.");
    if (!Array.isArray(body.webhooks) || body.webhooks.length > 10) fail(400, "Add up to 10 n8n webhooks.");
    const webhooks = body.webhooks.map(item => {
        if (!item || typeof item !== "object") fail(400, "Invalid webhook.");
        const existing = current.webhooks.find(hook => hook.id === item.id);
        const id = uuid.test(item.id || "") ? item.id : randomUUID();
        const url = webhookURL(item.url);
        const token = item.clearToken === true ? "" : text(item.token, 2048, "Webhook token") ||
            (existing?.url === url ? existing.token : "");
        if (/[^\x21-\x7e]/.test(token)) fail(400, "Webhook token must be plain ASCII without spaces.");
        return { id, name: text(item.name, 80, "Webhook name", true), url, token };
    });
    if (new Set(webhooks.map(hook => hook.id)).size !== webhooks.length) fail(400, "Duplicate webhook.");
    if (body.active_webhook && !webhooks.some(hook => hook.id === body.active_webhook)) fail(400, "Select a valid active webhook.");
    return {
        name: botName(body.name), color: body.color, greeting: text(body.greeting, 500, "Greeting", true),
        prompt: text(body.prompt, 4000, "AI instructions"), origins: widgetOrigins(body.origins),
        avatar: body.avatar === undefined ? current.avatar : avatarImage(body.avatar),
        launcher_icon: body.launcher_icon === undefined ? current.launcher_icon : avatarImage(body.launcher_icon),
        webhooks, active_webhook: body.active_webhook || null,
        auto_open: body.auto_open === undefined ? current.auto_open : body.auto_open === true,
        cache_replies: body.cache_replies === undefined ? current.cache_replies : body.cache_replies === true,
        nudges: nudges(body.nudges ?? current.nudges),
        data_api_url: body.data_api_url === undefined ? current.data_api_url : dataURL(text(body.data_api_url, 2048, "Data API URL")),
quick_replies: quickReplies(body.quick_replies ?? current.quick_replies)
    };
}

export function dashboardBot({ company, ...bot }) {
    return { ...bot, webhooks: bot.webhooks.map(({ token, ...hook }) => ({ ...hook, hasToken: Boolean(token) })) };
}
