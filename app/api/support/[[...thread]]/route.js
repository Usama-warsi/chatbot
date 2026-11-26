import { chatAction, checkSameOrigin, database, errorResponse, fail, json, messageFields, readJson, requireStaff, uuid } from "../../../../lib/server";

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const { thread = [] } = await params;
        if (!thread.length) {
            const { data, error } = await database().from("support_conversations")
                .select("id,site,mode,revision,updated_at,preview,agent_email")
                .order("updated_at", { ascending: false }).order("id").limit(100);
            if (error) throw error;
            return json({ email: user.email, conversations: data });
        }
        if (thread.length !== 1 || !uuid.test(thread[0])) fail(404, "Conversation not found.");
        return json(await chatAction("read_staff", { conversation_id: thread[0] }));
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const { thread = [] } = await params;
        const [id, action] = thread;
        if (thread.length !== 2 || !uuid.test(id) || !["join", "release", "reply"].includes(action)) {
            fail(404, "Unknown support action.");
        }
        const body = await readJson(request);
        const fields = action === "reply" ? messageFields(body) : {};
        return json(await chatAction(action, { conversation_id: id, staff_email: user.email, ...fields }));
    } catch (error) {
        return errorResponse(error);
    }
}
