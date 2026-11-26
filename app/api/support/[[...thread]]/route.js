import { chatAction, checkSameOrigin, database, errorResponse, fail, json, messageFields, readJson, requireStaff, uuid } from "../../../../lib/server";
import { requireBot } from "../../../../lib/bots";

async function scope(request, user) {
    const id = new URL(request.url).searchParams.get("bot");
    if (id === "legacy" && user.admin) return null;
    await requireBot(user, id);
    return id;
}

function forBot(query, bot) {
    return bot ? query.eq("bot_id", bot) : query.is("bot_id", null);
}

async function findConversation(id, bot) {
    if (!id || !uuid.test(id)) fail(404, "Conversation not found.");
    const { data, error } = await forBot(database().from("support_conversations").select("id"), bot)
        .eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Conversation not found.");
}

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const bot = await scope(request, user);
        const { thread = [] } = await params;
        if (!thread.length) {
            const { data, error } = await forBot(database().from("support_conversations")
                .select("id,site,mode,revision,updated_at,preview,agent_email"), bot)
                .order("updated_at", { ascending: false }).order("id").limit(100);
            if (error) throw error;
            return json({ email: user.email, conversations: data });
        }
        if (thread.length !== 1 || !uuid.test(thread[0])) fail(404, "Conversation not found.");
        await findConversation(thread[0], bot);
        return json(await chatAction("read_staff", { conversation_id: thread[0] }));
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const bot = await scope(request, user);
        const { thread = [] } = await params;
        const [id, action] = thread;
        if (thread.length !== 2 || !uuid.test(id) || !["join", "release", "reply", "typing"].includes(action)) {
            fail(404, "Unknown support action.");
        }
        await findConversation(id, bot);
        const body = await readJson(request);
        const fields = action === "reply" ? messageFields(body) : {};
        if (action === "typing") {
            if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail(400, "Invalid conversation revision.");
            fields.content = String(body.revision);
        }
        return json(await chatAction(action, { conversation_id: id, staff_email: user.email, ...fields }));
    } catch (error) {
        return errorResponse(error);
    }
}
