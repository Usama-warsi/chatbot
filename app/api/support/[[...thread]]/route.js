import { listBots } from "../../../../lib/bots";
import {
    broadcast, chatAction, checkSameOrigin, companyTopic, conversationTopic, database, emailAddress, errorResponse, fail, json,
    messageFields, readJson, requireCompany, requireStaff, text, uuid
} from "../../../../lib/server";
import { visitorSummary } from "../../../../lib/visitors";

const views = ["open", "mine", "unassigned", "closed", "all"];
const staffActions = ["join", "release", "reply", "note", "typing", "close", "reopen", "assign", "tags", "visitor", "read"];

async function scope(request, user) {
    const params = new URL(request.url).searchParams;
    const company = requireCompany(user, params.get("company"));
    const bots = (await listBots(user, company.id)).map(bot => bot.id);
    return { company, bots, params };
}

async function findConversation(id, bots) {
    if (!id || !uuid.test(id)) fail(404, "Conversation not found.");
    const { data, error } = await database().from("support_conversations")
        .select("id,bot_id,visitor_key,mode,status,assignee_email,tags,rating,created_at,revision")
        .eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data || !bots.includes(data.bot_id)) fail(404, "Conversation not found.");
    return data;
}

async function visitorsByKey(keys) {
    if (!keys.length) return new Map();
    const { data, error } = await database().from("support_visitors")
        .select("visitor_key,info,name,email,first_seen,last_seen,visits").in("visitor_key", keys);
    if (error) throw error;
    return new Map(data.map(item => [item.visitor_key, item]));
}

async function searchIds(bots, query) {
    const db = database();
    const safe = query.replace(/[^\p{L}\p{N}@._ -]/gu, "").trim();
    if (!safe) return { ids: [], keys: [] };
    const pattern = "%" + safe + "%";
    const [messages, visitors] = await Promise.all([
        db.from("support_messages").select("conversation_id, support_conversations!inner(bot_id)")
            .in("support_conversations.bot_id", bots).ilike("text", pattern).limit(300),
        db.from("support_visitors").select("visitor_key").in("bot_id", bots)
            .or(`name.ilike."${pattern}",email.ilike."${pattern}"`).limit(100)
    ]);
    if (messages.error) throw messages.error;
    if (visitors.error) throw visitors.error;
    return { ids: [...new Set(messages.data.map(item => item.conversation_id))], keys: visitors.data.map(item => item.visitor_key) };
}

async function listConversations(user, { bots, params }) {
    const view = views.includes(params.get("view")) ? params.get("view") : "open";
    const bot = params.get("bot");
    const filter = bot && bots.includes(bot) ? [bot] : bots;
    if (!filter.length) return [];
    let query = database().from("support_conversations")
        .select("id,bot_id,visitor_key,site,mode,status,revision,last_visitor_revision,updated_at,created_at,preview,agent_email,assignee_email,tags,rating")
        .in("bot_id", filter).order("updated_at", { ascending: false }).order("id").limit(150);
    if (view === "open") query = query.eq("status", "open");
    if (view === "closed") query = query.eq("status", "closed");
    if (view === "mine") query = query.eq("status", "open").eq("assignee_email", user.email);
    if (view === "unassigned") query = query.eq("status", "open").is("assignee_email", null);
    const search = (params.get("q") || "").trim().slice(0, 100);
    if (search) {
        const { ids, keys } = await searchIds(filter, search);
        if (!ids.length && !keys.length) return [];
        const parts = [];
        if (ids.length) parts.push(`id.in.(${ids.join(",")})`);
        if (keys.length) parts.push(`visitor_key.in.(${keys.join(",")})`);
        query = query.or(parts.join(","));
    }
    const { data, error } = await query;
    if (error) throw error;
    const db = database();
    const [visitors, reads] = await Promise.all([
        visitorsByKey(data.map(item => item.visitor_key)),
        data.length ? db.from("support_read_state").select("conversation_id,revision").eq("email", user.email)
            .in("conversation_id", data.map(item => item.id)) : { data: [] }
    ]);
    if (reads.error) throw reads.error;
    const read = new Map(reads.data.map(item => [item.conversation_id, item.revision]));
    const now = Date.now();
    return data.map(({ visitor_key, last_visitor_revision, ...chat }) => {
        const visitor = visitorSummary(visitors.get(visitor_key), now);
        return {
            ...chat,
            unread: last_visitor_revision > (read.get(chat.id) ?? -1),
            visitor: visitor && { name: visitor.name, email: visitor.email, country: visitor.country,
                countryCode: visitor.countryCode, city: visitor.city, online: visitor.online }
        };
    });
}

async function markRead(conversation, email, revision) {
    const { error } = await database().from("support_read_state")
        .upsert({ conversation_id: conversation, email, revision }, { onConflict: "conversation_id,email" });
    if (error) throw error;
}

async function thread(conversation, user) {
    const snapshot = await chatAction("read_staff", { conversation_id: conversation.id });
    const visitors = await visitorsByKey([conversation.visitor_key]);
    const { data: row, error } = await database().from("support_conversations")
        .select("status,assignee_email,tags,rating,created_at,bot_id").eq("id", conversation.id).single();
    if (error) throw error;
    return {
        ...snapshot, status: row.status, assignee: row.assignee_email, tags: row.tags, rating: row.rating,
        createdAt: row.created_at, bot: row.bot_id, channel: conversationTopic(conversation.visitor_key),
        visitor: visitorSummary(visitors.get(conversation.visitor_key))
    };
}

function announce(company, conversation, kind) {
    return broadcast([
        { topic: companyTopic(company.realtime_key), event: "conversation", payload: { id: conversation.id, bot: conversation.bot_id, kind } },
        { topic: conversationTopic(conversation.visitor_key), event: "update", payload: {} }
    ]);
}

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const context = await scope(request, user);
        const { thread: parts = [] } = await params;
        if (!parts.length) return json({ email: user.email, conversations: await listConversations(user, context) });
        if (parts.length !== 1) fail(404, "Conversation not found.");
        const conversation = await findConversation(parts[0], context.bots);
        const result = await thread(conversation, user);
        await markRead(conversation.id, user.email, result.revision);
        return json(result);
    } catch (error) {
        return errorResponse(error);
    }
}

async function updateConversation(conversation, changes) {
    const { error } = await database().from("support_conversations").update(changes).eq("id", conversation.id);
    if (error) throw error;
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const context = await scope(request, user);
        const { thread: parts = [] } = await params;
        const [id, action] = parts;
        if (parts.length !== 2 || !staffActions.includes(action)) fail(404, "Unknown support action.");
        const conversation = await findConversation(id, context.bots);
        const body = await readJson(request);
        if (action === "read") {
            await markRead(conversation.id, user.email, conversation.revision);
            return json({ ok: true });
        }
        if (action === "assign") {
            let email = null;
            if (body.email) {
                email = emailAddress(body.email);
                const { data, error } = await database().from("support_company_members").select("email")
                    .eq("company_id", context.company.id).eq("email", email).maybeSingle();
                if (error) throw error;
                if (!data && !(user.superAdmin && email === user.email)) fail(400, "Choose a member of this company.");
            }
            await updateConversation(conversation, { assignee_email: email });
        } else if (action === "tags") {
            if (!Array.isArray(body.tags) || body.tags.length > 10) fail(400, "Add up to 10 tags.");
            const tags = [...new Set(body.tags.map(tag => text(tag, 30, "Tag", true).toLowerCase()))];
            await updateConversation(conversation, { tags });
        } else if (action === "visitor") {
            const fields = { name: text(body.name, 80, "Visitor name") };
            fields.email = body.email ? emailAddress(body.email) : "";
            const { error } = await database().from("support_visitors").update(fields).eq("visitor_key", conversation.visitor_key);
            if (error) throw error;
        } else {
            const fields = ["reply", "note"].includes(action) ? messageFields(body) : {};
            if (action === "typing") {
                if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail(400, "Invalid conversation revision.");
                fields.content = String(body.revision);
            }
            // Replying takes the chat over from the AI (and reopens it if closed), so agents never wait on a join.
            if (action === "reply") {
                if (conversation.status === "closed") await chatAction("reopen", { conversation_id: id, staff_email: user.email });
                if (conversation.mode !== "human") await chatAction("join", { conversation_id: id, staff_email: user.email });
            }
            await chatAction(action, { conversation_id: id, staff_email: user.email, ...fields });
            if (["join", "reply"].includes(action) && !conversation.assignee_email) {
                await updateConversation(conversation, { assignee_email: user.email });
            }
        }
        if (action === "typing") {
            await broadcast([{ topic: conversationTopic(conversation.visitor_key), event: "update", payload: {} }]);
            return json({ ok: true });
        }
        await announce(context.company, conversation, action);
        const result = await thread(conversation, user);
        await markRead(conversation.id, user.email, result.revision);
        return json(result);
    } catch (error) {
        return errorResponse(error);
    }
}
