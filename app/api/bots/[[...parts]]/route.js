import { botSettings, dashboardBot, requireBot } from "../../../../lib/bots";
import { deleteCachedReplies, listCachedReplies } from "../../../../lib/reply-cache";
import { checkSameOrigin, database, errorResponse, fail, json, readJson, requireCompany, requireStaff } from "../../../../lib/server";

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const { parts = [] } = await params;
        const [id, action] = parts;
        if (parts.length === 2 && action === "cache") {
            await requireBot(user, id);
            return json({ answers: await listCachedReplies(id) });
        }
        if (parts.length !== 1) fail(404, "Chatbot not found.");
        const { bot } = await requireBot(user, id);
        return json(dashboardBot(bot));
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const { parts = [] } = await params;
        const [id, action] = parts;
        const { bot } = await requireBot(user, id);
        requireCompany(user, bot.company_id, true);
        const body = await readJson(request, 262144);
        const db = database();
        if (parts.length === 2 && action === "delete") {
            if (body.confirm !== bot.name) fail(400, "Type the chatbot name to confirm.");
            const { error } = await db.from("support_bots").delete().eq("id", id);
            if (error) throw error;
            return json({ deleted: true });
        }
        if (parts.length === 2 && action === "cache") {
            await deleteCachedReplies(id, body.id);
            return json({ answers: await listCachedReplies(id) });
        }
        if (parts.length !== 1) fail(404, "Unknown chatbot action.");
        if (body.revision !== bot.revision) fail(409, "Settings changed elsewhere. Reload settings and try again.");
        const settings = botSettings(body, bot);
        const { data, error } = await db.from("support_bots").update({ ...settings, revision: bot.revision + 1 })
            .eq("id", id).eq("revision", bot.revision).select().maybeSingle();
        if (error) throw error;
        if (!data) fail(409, "Settings changed elsewhere. Reload settings and try again.");
        // Saved AI answers follow the old instructions, so start over when they change.
        if (data.prompt !== bot.prompt) await deleteCachedReplies(id, "all");
        return json(dashboardBot(data));
    } catch (error) {
        return errorResponse(error);
    }
}
