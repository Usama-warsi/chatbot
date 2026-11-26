import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { database, emailAddress, fail, uuid } from "./server";

export async function readBot(id) {
    if (!id || !uuid.test(id)) fail(404, "Chatbot not found.");
    const { data, error } = await database().from("support_bots").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Chatbot not found.");
    return data;
}

export async function requireBot(user, id) {
    if (!id || !uuid.test(id)) fail(404, "Chatbot not found.");
    if (user.admin) return;
    const { data, error } = await database().from("support_bot_members").select("bot_id")
        .eq("bot_id", id).eq("email", user.email).maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Chatbot not found.");
}

export async function listBots(user) {
    const db = database();
    const query = db.from("support_bots").select("id,name").order("name");
    if (!user.admin) {
        const { data, error } = await db.from("support_bot_members").select("bot_id").eq("email", user.email);
        if (error) throw error;
        if (!data.length) return [];
        query.in("id", data.map(member => member.bot_id));
    }
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

function text(value, limit, label, required = false) {
    const result = typeof value === "string" ? value.trim() : "";
    if ((required && !result) || result.length > limit) fail(400, label + " is missing or too long.");
    return result;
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

export async function saveAgentProfile(botId, email, body) {
    const profile = { name: text(body.name, 80, "Display name", true), avatar: avatarImage(body.avatar) };
    const { error } = await database().from("support_agent_profiles").upsert({
        bot_id: botId, email, display_name: profile.name, avatar: profile.avatar
    }, { onConflict: "bot_id,email" });
    if (error) throw error;
    return profile;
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
        webhooks, active_webhook: body.active_webhook || null
    };
}

export function dashboardBot(bot) {
    return { ...bot, webhooks: bot.webhooks.map(({ token, ...hook }) => ({ ...hook, hasToken: Boolean(token) })) };
}

export async function inviteBotMember(id, value) {
    const email = emailAddress(value);
    const { error } = await database().from("support_bot_members")
        .upsert({ bot_id: id, email }, { onConflict: "bot_id,email", ignoreDuplicates: true });
    if (error) throw error;
    const auth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const { error: delivery } = await auth.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (delivery) console.error("Invite delivery failed:", delivery.code || delivery.status);
    return { email, sent: !delivery };
}
