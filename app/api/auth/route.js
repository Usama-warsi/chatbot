import { authClient, checkSameOrigin, errorResponse, fail, isStaff, json, readJson, requireStaff } from "../../../lib/server";

export async function GET(request) {
    try {
        const user = await requireStaff(request);
        return json({ email: user.email });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request) {
    try {
        checkSameOrigin(request);
        const body = await readJson(request);
        const supabase = await authClient(request);
        if (body.action === "logout") {
            const { error } = await supabase.auth.signOut({ scope: "local" });
            if (error) throw error;
            return json({ ok: true });
        }
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            fail(400, "Enter a valid email address.");
        }
        if (body.action === "send") {
            if (isStaff(email)) {
                const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
                if (error?.status === 429) fail(429, "Wait a minute before requesting another code.");
                if (error && !["otp_disabled", "user_not_found", "signup_disabled"].includes(error.code)) throw error;
            }
            return json({ ok: true });
        }
        if (body.action === "verify") {
            if (!isStaff(email) || typeof body.token !== "string" || !/^\d{6,10}$/.test(body.token)) {
                fail(400, "Enter a valid email code.");
            }
            const { error } = await supabase.auth.verifyOtp({ email, token: body.token, type: "email" });
            if (error?.status === 429) fail(429, "Too many attempts. Try again later.");
            if (error?.status >= 500) throw error;
            if (error) fail(400, "This code is invalid or expired. Request a new code.");
            return json({ email });
        }
        fail(400, "Unknown login action.");
    } catch (error) {
        return errorResponse(error);
    }
}
