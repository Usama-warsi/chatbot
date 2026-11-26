import { agentProfile, botName, botSettings, dashboardBot, inviteBotMember, listBots, readBot, requireBot, saveAgentProfile } from "../../../../lib/bots";
import { checkSameOrigin, database, emailAddress, errorResponse, fail, json, readJson, requireStaff } from "../../../../lib/server";

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const { parts = [] } = await params;
        if (!parts.length) return json({ bots: await listBots(user) });
        if (parts.length !== 1) fail(404, "Chatbot not found.");
        await requireBot(user, parts[0]);
        const bot = dashboardBot(await readBot(parts[0]));
        bot.profile = await agentProfile(bot.id, user.email);
        if (user.admin) {
            const { data, error } = await database().from("support_bot_members").select("email")
                .eq("bot_id", bot.id).order("email");
            if (error) throw error;
            bot.members = data.map(item => item.email);
        }
        return json(bot);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const { parts = [] } = await params;
        const body = await readJson(request, 131072);
        const db = database();
        if (!parts.length) {
            if (!user.admin) fail(403, "Only admins can create chatbots.");
            const { data, error } = await db.from("support_bots").insert({ name: botName(body.name) }).select("id,name").single();
            if (error) throw error;
            return json(data, 201);
        }
        const [id, action] = parts;
        await requireBot(user, id);
        const bot = await readBot(id);
        if (parts.length === 2 && action === "profile") return json(await saveAgentProfile(id, user.email, body));
        if (parts.length === 1) {
            if (body.revision !== bot.revision) fail(409, "Settings changed elsewhere. Reload settings and try again.");
            const settings = botSettings(body, bot);
            const { data, error } = await db.from("support_bots").update({ ...settings, revision: bot.revision + 1 })
                .eq("id", id).eq("revision", bot.revision).select().maybeSingle();
            if (error) throw error;
            if (!data) fail(409, "Settings changed elsewhere. Reload settings and try again.");
            return json(dashboardBot(data));
        }
        if (parts.length !== 2 || !["invite", "revoke"].includes(action)) fail(404, "Unknown chatbot action.");
        if (!user.admin) fail(403, "Only admins can manage invitations.");
        if (action === "invite") return json(await inviteBotMember(id, body.email));
        const { error } = await db.from("support_bot_members").delete().eq("bot_id", id).eq("email", emailAddress(body.email));
        if (error) throw error;
        return json({ ok: true });
    } catch (error) {
        return errorResponse(error);
    }
}
