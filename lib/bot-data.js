import { botSettings } from "./bots";
import { database, fail } from "./server";

const SETTINGS = "cynn-chat-settings";
const CHATS = "cynn-chat-data";

// Reads every row of a query in pages, since PostgREST returns at most 1,000 rows per request.
async function everyRow(build) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await build().range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
    }
}

function groupBy(list, key) {
    const groups = new Map();
    for (const item of list) {
        const value = item[key];
        if (!groups.has(value)) groups.set(value, []);
        groups.get(value).push(item);
    }
    return groups;
}

function chunks(list, size) {
    return Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));
}

export function exportFile(bot, part, data) {
    const name = bot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "chatbot";
    return new Response(JSON.stringify(data, null, 2), { headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}-${part}-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "no-store"
    } });
}

// Webhook tokens stay on the server; a file can be shared without leaking them.
export function exportSettings(bot) {
    return {
        type: SETTINGS, version: 1, exportedAt: new Date().toISOString(), chatbot: bot.name,
        settings: {
            name: bot.name, color: bot.color, greeting: bot.greeting, prompt: bot.prompt, avatar: bot.avatar,
            launcher_icon: bot.launcher_icon, auto_open: bot.auto_open, cache_replies: bot.cache_replies,
            quick_replies: bot.quick_replies, nudges: bot.nudges, origins: bot.origins, data_api_url: bot.data_api_url,
            webhooks: bot.webhooks.map(({ name, url }) => ({ name, url }))
        }
    };
}

export async function exportChats(bot) {
    const db = database();
    const conversations = await everyRow(() => db.from("support_conversations")
        .select("id,visitor_key,site,mode,status,rating,tags,assignee_email,created_at,updated_at")
        .eq("bot_id", bot.id).order("created_at").order("id"));
    const messages = [];
    for (const ids of chunks(conversations.map(chat => chat.id), 100)) {
        messages.push(...await everyRow(() => db.from("support_messages").select("conversation_id,sequence,role,text,actor,events,at")
            .in("conversation_id", ids).order("conversation_id").order("sequence")));
    }
    const visitors = await everyRow(() => db.from("support_visitors").select("visitor_key,info,name,email,first_seen,last_seen,visits")
        .eq("bot_id", bot.id).order("first_seen").order("visitor_key"));
    const pages = await everyRow(() => db.from("support_page_views").select("visitor_key,url,title,at")
        .eq("bot_id", bot.id).order("id"));
    const byChat = groupBy(messages, "conversation_id");
    const byVisitor = groupBy(pages, "visitor_key");
    const people = new Map(visitors.map(({ visitor_key, ...visitor }) =>
        [visitor_key, { ...visitor, pages: (byVisitor.get(visitor_key) || []).map(({ visitor_key: _, ...page }) => page) }]));
    return {
        type: CHATS, version: 1, exportedAt: new Date().toISOString(), chatbot: bot.name,
        conversations: conversations.map(({ visitor_key, ...chat }) => ({
            ...chat, visitor: people.get(visitor_key) || null,
            messages: (byChat.get(chat.id) || []).map(({ conversation_id, sequence, ...message }) => message)
        })),
        visitorsWithoutChat: [...people.entries()].filter(([key]) => !conversations.some(chat => chat.visitor_key === key))
            .map(([, visitor]) => visitor)
    };
}

// Applies an exported settings file to another chatbot. The chatbot keeps its own name,
// website origins and webhooks, which belong to its website rather than to its behavior.
export function importedSettings(file, bot) {
    if (file?.type !== SETTINGS || !file.settings || typeof file.settings !== "object") {
        fail(400, "Choose a settings file exported from Cynn Chat.");
    }
    const value = file.settings;
    const pick = key => value[key] ?? bot[key];
    const list = key => {
        const items = value[key] ?? bot[key];
        if (!Array.isArray(items)) fail(400, "The settings file is damaged.");
        return items.map(item => item && typeof item === "object" ? { ...item, id: undefined } : item);
    };
    return botSettings({
        name: bot.name, origins: bot.origins, active_webhook: bot.active_webhook,
        webhooks: bot.webhooks.map(({ id, name, url }) => ({ id, name, url })),
        color: pick("color"), greeting: pick("greeting"), prompt: pick("prompt"), avatar: pick("avatar"),
        launcher_icon: pick("launcher_icon"), auto_open: pick("auto_open"), cache_replies: pick("cache_replies"),
        quick_replies: list("quick_replies"), nudges: list("nudges")
    }, bot);
}
