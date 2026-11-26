"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";

// Loads the signed-in session, or sends the browser back to the login page.
export function useSession() {
    const router = useRouter();
    const [session, setSession] = useState(null);
    const [error, setError] = useState("");
    const logout = useCallback(() => router.replace("/"), [router]);
    useEffect(() => {
        let active = true;
        api("/api/auth").then(result => { if (active) setSession(result); }).catch(problem => {
            if (!active) return;
            if ([401, 403].includes(problem.status)) logout();
            else setError(problem.message);
        });
        return () => { active = false; };
    }, [logout]);
    return { session, error, logout };
}
