import { after } from "next/server";
import { chatAction, database, errorResponse, fail, json, messageFields, originOf, readJson, uuid, visitorKey } from "../../../lib/server";

export const maxDuration = 120;

function cors(request) {
    const origin = request.headers.get("origin");
    if (!origin) return { Vary: "Origin" };
    const allowed = (process.env.CHAT_ORIGINS || "").split(",").map(value => value.trim());
    if (origin !== originOf(request) && !allowed.includes(origin)) fail(403, "Website origin is not configured.");
    return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

async function reply(conversation, fields, site) {
    const args = { conversation_id: conversation, message_id: fields.message_id };
    let output;
    try {
        const { data: context, error } = await database().rpc("support_ai_context", args);
        if (error) throw error;
        if (!context.allowed) return;
        const endpoint = new URL(process.env.N8N_WEBHOOK_URL);
        const response = await fetch(endpoint, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(95000),
            headers: {
                "Content-Type": "application/json",
                ...(process.env.N8N_WEBHOOK_TOKEN && { Authorization: "Bearer " + process.env.N8N_WEBHOOK_TOKEN })
            },
            body: JSON.stringify({
                message: fields.content, sessionId: conversation, domain: site,
                history: context.history,
                prompt: process.env.CHAT_PROMPT || "", apiUrl: process.env.CHAT_SITE_DATA_URL || ""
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
        return new Response(null, { status: 204, headers: {
            ...cors(request), "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Chat-Session"
        } });
    } catch (error) {
        return errorResponse(error);
    }
}

async function handle(request) {
    let headers;
    try {
        headers = cors(request);
        const token = request.headers.get("x-chat-session");
        if (!token || !uuid.test(token)) fail(400, "Invalid visitor session.");
        const key = { visitor_key: visitorKey(token.toLowerCase()) };
        if (request.method === "GET") return json(await chatAction("read_visitor", key), 200, headers);
        const fields = messageFields(await readJson(request));
        const site = new URL(request.headers.get("origin") || originOf(request)).host;
        const { dispatchId, dispatchSite, ...snapshot } = await chatAction("visitor", { ...key, ...fields, site_name: site });
        if (dispatchId) after(() => reply(dispatchId, fields, dispatchSite));
        return json(snapshot, 202, headers);
    } catch (error) {
        return errorResponse(error, headers);
    }
}

export const GET = handle;
export const POST = handle;
