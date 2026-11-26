import Script from "next/script";

export default async function Demo({ searchParams }) {
    const { bot } = await searchParams;
    return <>
        <header className="masthead"><h1>Live Chat Demo</h1><a href="/support">Support inbox</a></header>
        <section className="demo">
            <h2>Try the visitor chat</h2>
            <p>{bot ? "Send a message from the chat widget. Open the support inbox in a second tab to join the conversation."
                : "Select a chatbot in the dashboard and open its visitor preview."}</p>
        </section>
        {typeof bot === "string" && <Script src="/chatbot.js" strategy="afterInteractive" data-chatbot-id={bot} />}
    </>;
}
