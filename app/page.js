"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./ui/client";
import Login from "./ui/login";

const home = session => session.platform && !session.companies.length ? "/admin" : "/dashboard";

export default function Home() {
    const router = useRouter();
    const [ready, setReady] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        // Implicit-flow sign-in links return tokens in the URL fragment; hand them to the server once.
        const hash = new URLSearchParams(location.hash.slice(1));
        const failedLink = new URLSearchParams(location.search).get("login") === "link-failed";
        if (location.hash || failedLink) history.replaceState(null, "", "/");
        if (hash.get("access_token") && hash.get("refresh_token")) {
            api("/api/auth", { action: "session", access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token") })
                .then(() => api("/api/auth"))
                .then(session => router.replace(home(session)))
                .catch(problem => { if (active) { setError(problem.message); setReady(true); } });
            return () => { active = false; };
        }
        if (hash.get("error_description") || failedLink) {
            setError(hash.get("error_description") || "This sign-in link is invalid or expired. Request a new code below.");
        }
        api("/api/auth").then(session => router.replace(home(session))).catch(problem => {
            if (!active) return;
            if (![401, 403].includes(problem.status)) setError(problem.message);
            setReady(true);
        });
        return () => { active = false; };
    }, [router]);

    if (!ready) return <div className="page-loading" role="status">Loading…</div>;
    return <>
        {error && <p className="startup-error" role="alert">{error}</p>}
        <Login onLogin={session => router.replace(home(session))} />
    </>;
}
