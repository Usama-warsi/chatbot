import { agentProfile, botName, listBots, saveAgentProfile } from "../../../../../lib/bots";
import { companyStats, inviteMember, listCanned, listMembers, saveCanned, updateMember } from "../../../../../lib/companies";
import {
    checkSameOrigin, companyTopic, database, errorResponse, fail, json, originOf, readJson, requireCompany, requireStaff
} from "../../../../../lib/server";
import { visitorSummary } from "../../../../../lib/visitors";

// Live visitors were seen in the last 90 seconds; history covers the last 30 days.
async function listVisitors(botIds, history) {
    if (!botIds.length) return [];
    const db = database();
    const { data, error } = await db.from("support_visitors").select("visitor_key,bot_id,info,name,email,first_seen,last_seen,visits")
        .in("bot_id", botIds).gte("last_seen", new Date(Date.now() - (history ? 30 * 864e5 : 90000)).toISOString())
        .order("last_seen", { ascending: false }).limit(history ? 300 : 200);
    if (error) throw error;
    if (!data.length) return [];
    const { data: chats, error: chatError } = await db.from("support_conversations").select("id,visitor_key,status")
        .in("visitor_key", data.map(item => item.visitor_key));
    if (chatError) throw chatError;
    const now = Date.now();
    return data.map(visitor => {
        const chat = chats.find(item => item.visitor_key === visitor.visitor_key);
        return {
            key: visitor.visitor_key, bot: visitor.bot_id, conversation: chat?.id || null, status: chat?.status || null,
            ...visitorSummary(visitor, now)
        };
    });
}

async function pageViews(botIds, key) {
    if (!botIds.length) return [];
    const { data, error } = await database().from("support_page_views").select("url,title,at")
        .eq("visitor_key", key).in("bot_id", botIds).order("at", { ascending: false }).limit(500);
    if (error) throw error;
    return data;
}

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        const { id, parts = [] } = await params;
        const company = requireCompany(user, id);
        const [section] = parts;
        if (parts.length > 1 && !(section === "visitors" && parts.length === 2)) fail(404, "Not found.");
        if (!section) {
            const bots = await listBots(user, id);
            return json({
                company: { id: company.id, name: company.name, role: company.role },
                topic: companyTopic(company.realtime_key),
                bots, stats: await companyStats(bots.map(bot => bot.id)), canCreateBots: user.superAdmin
            });
        }
        if (section === "visitors") {
            const botIds = (await listBots(user, id)).map(bot => bot.id);
            if (parts[1]) return json({ pages: await pageViews(botIds, parts[1]) });
            return json({ visitors: await listVisitors(botIds, new URL(request.url).searchParams.get("range") === "history") });
        }
        if (section === "canned") return json({ replies: await listCanned(id) });
        if (section === "profile") {
            const [bot] = await listBots(user, id);
            return json(bot ? await agentProfile(bot.id, user.email) : { name: "", avatar: "" });
        }
        if (section === "members") {
            requireCompany(user, id, true);
            return json({ members: await listMembers(id), bots: await listBots(user, id) });
        }
        fail(404, "Not found.");
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        const { id, parts = [] } = await params;
        const company = requireCompany(user, id);
        const body = await readJson(request, 65536);
        const path = parts.join("/");
        if (path === "profile") {
            const bots = await listBots(user, id);
            return json(await saveAgentProfile(bots.map(bot => bot.id), user.email, body));
        }
        requireCompany(user, id, true);
        if (path === "bots") {
            // Chatbots are set up by Cynn Studios; company owners ask a platform administrator.
            if (!user.superAdmin) fail(403, "Only a Cynn Studios administrator can create chatbots. Contact your administrator to add one.");
            const { data, error } = await database().from("support_bots").insert({ name: botName(body.name), company_id: id })
                .select("id,name").single();
            if (error) throw error;
            return json(data, 201);
        }
        if (path === "members") return json(await inviteMember(company, id, body, originOf(request)));
        if (path === "members/update") return json(await updateMember(company, id, body));
        if (path === "canned") return json(await saveCanned(id, body));
        fail(404, "Not found.");
    } catch (error) {
        return errorResponse(error);
    }
}
