import Script from "next/script";

export const metadata = { title: "Visitor preview | Cynn Chat" };

export default async function Demo({ searchParams }) {
    const { bot } = await searchParams;
    return <main className="demo-page">
        <header className="masthead"><strong>Visitor preview</strong><a href="/dashboard">Back to dashboard</a></header>
        <section className="demo">
            <h1>Try the visitor chat</h1>
            <p>{bot ? "Send a message from the chat widget in the corner. Keep the dashboard open in another tab to hear the alert and reply live."
                : "Open a chatbot in the dashboard and choose Visitor preview."}</p>
        </section>
        {typeof bot === "string" && <Script src="/chatbot.js" strategy="afterInteractive" data-chatbot-id={bot} />}
    </main>;
}
