"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { api } from "./client";

// Light lettering for dark backgrounds and dark lettering for light ones; CSS shows the one matching the theme.
export function BrandLogo({ width = 152 }) {
    const height = Math.round(width * 56 / 152);
    return <>
        <Image className="brand-logo logo-dark" src="/brand/logo-dark.png" alt="Cynn Studios" width={width} height={height} priority />
        <Image className="brand-logo logo-light" src="/brand/logo-light.png" alt="Cynn Studios" width={width} height={height} priority />
    </>;
}

export default function Login({ onLogin }) {
    const [email, setEmail] = useState("");
    const [sent, setSent] = useState(false);
    const [token, setToken] = useState("");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [resendAt, setResendAt] = useState(0);
    const [now, setNow] = useState(0);
    const countdown = Math.max(0, Math.ceil((resendAt - now) / 1000));

    useEffect(() => {
        if (!countdown) return;
        const timer = setTimeout(() => setNow(Date.now()), 1000);
        return () => clearTimeout(timer);
    }, [countdown, now]);

    async function action(name) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            await api("/api/auth", { action: name, email, token });
            if (name === "verify") onLogin(await api("/api/auth"));
            else {
                const stamp = Date.now();
                setSent(true);
                setToken("");
                setNow(stamp);
                setResendAt(stamp + 60000);
                setNotice("If this email has access, a sign-in code is on its way.");
            }
        } catch (problem) {
            setError(problem.message);
        } finally {
            setBusy(false);
        }
    }

    return <main className="auth-page">
        <section className="auth-hero" aria-hidden="true">
            <BrandLogo width={170} />
            <div>
                <h2>Every conversation, one inbox.</h2>
                <p>AI answers first, your team steps in live. See who is on your site, where they came from, and reply in real time.</p>
            </div>
            <ul>
                <li>Real-time inbox with instant alerts</li>
                <li>Live visitors with location and device</li>
                <li>Companies, roles and team access</li>
            </ul>
        </section>
        <section className="login-card" aria-labelledby="login-title">
            <h1 id="login-title">{sent ? "Check your email" : "Sign in to Cynn Chat"}</h1>
            <p>{sent ? <>Enter the code sent to <strong>{email}</strong></> : "We'll email you a one-time code. No password needed."}</p>
            <form onSubmit={event => { event.preventDefault(); action(sent ? "verify" : "send"); }}>
                {sent ? <>
                    <label htmlFor="otp">Sign-in code</label>
                    <input key="otp" id="otp" className="otp-input" autoFocus autoComplete="one-time-code" inputMode="numeric" value={token}
                        onChange={event => setToken(event.target.value.replace(/\D/g, "").slice(0, 10))}
                        pattern="[0-9]{6,10}" placeholder="••••••" required />
                </> : <>
                    <label htmlFor="email">Work email</label>
                    <input key="email" id="email" autoComplete="email" type="email" maxLength={254} placeholder="you@company.com"
                        value={email} onChange={event => setEmail(event.target.value)} required autoFocus />
                </>}
                <button className="primary" type="submit" disabled={busy}>{busy ? "Please wait…" : sent ? "Verify and sign in" : "Email me a code"}</button>
                {!sent && <button className="secondary wide" type="button" disabled={busy} onClick={event => {
                    if (!event.currentTarget.form.reportValidity()) return;
                    setError(""); setNotice(""); setSent(true);
                }}>I already have a code</button>}
                {notice && <p className="form-notice" role="status">{notice}</p>}
                {error && <p className="form-error" role="alert">{error}</p>}
            </form>
            {sent && <div className="login-options">
                <button type="button" className="link-button" disabled={busy} onClick={() => { setSent(false); setError(""); setNotice(""); }}>Use another email</button>
                <button type="button" className="link-button" disabled={busy || Boolean(countdown)} onClick={() => action("send")}>
                    {countdown ? `Resend in ${countdown}s` : "Resend code"}
                </button>
            </div>}
        </section>
    </main>;
}
