import { companyName, inviteMember } from "../../../../lib/companies";
import { checkSameOrigin, database, errorResponse, fail, json, originOf, readJson, requireStaff, requireSuperAdmin, uuid } from "../../../../lib/server";

export async function GET(request) {
    try {
        requireSuperAdmin(await requireStaff(request));
        const db = database();
        const [companies, members, bots, conversations, online] = await Promise.all([
            db.from("support_companies").select("id,name,status,created_at").order("created_at"),
            db.from("support_company_members").select("company_id,email,role"),
            db.from("support_bots").select("id,company_id"),
            db.from("support_conversations").select("id", { count: "exact", head: true }),
            db.from("support_visitors").select("visitor_key", { count: "exact", head: true })
                .gte("last_seen", new Date(Date.now() - 90000).toISOString())
        ]);
        for (const result of [companies, members, bots, conversations, online]) if (result.error) throw result.error;
        return json({
            totals: {
                companies: companies.data.length, staff: new Set(members.data.map(item => item.email)).size,
                bots: bots.data.length, conversations: conversations.count || 0, online: online.count || 0
            },
            companies: companies.data.map(company => ({
                ...company,
                owners: members.data.filter(item => item.company_id === company.id && item.role === "owner").map(item => item.email),
                staff: members.data.filter(item => item.company_id === company.id).length,
                bots: bots.data.filter(item => item.company_id === company.id).length
            }))
        });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        requireSuperAdmin(await requireStaff(request));
        const { parts = [] } = await params;
        const body = await readJson(request);
        const db = database();
        if (!parts.length) {
            const name = companyName(body.name);
            const { data, error } = await db.from("support_companies").insert({ name }).select("id,name,status,created_at").single();
            if (error) throw error;
            let invite = null;
            if (body.ownerEmail) {
                invite = await inviteMember({ role: "owner" }, data.id, { email: body.ownerEmail, role: "owner" }, originOf(request));
            }
            return json({ ...data, invite }, 201);
        }
        const [id] = parts;
        if (parts.length !== 1 || !uuid.test(id)) fail(404, "Company not found.");
        const changes = {};
        if (body.name !== undefined) changes.name = companyName(body.name);
        if (body.status !== undefined) {
            if (!["active", "suspended"].includes(body.status)) fail(400, "Choose active or suspended.");
            changes.status = body.status;
        }
        const { data, error } = await db.from("support_companies").update(changes).eq("id", id)
            .select("id,name,status,created_at").maybeSingle();
        if (error) throw error;
        if (!data) fail(404, "Company not found.");
        return json(data);
    } catch (error) {
        return errorResponse(error);
    }
}
