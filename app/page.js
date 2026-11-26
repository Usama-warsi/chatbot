import Script from "next/script";

export default function Demo() {
    return <>
        <header className="masthead"><h1>Live Chat Demo</h1><a href="/support">Support inbox</a></header>
        <section className="demo">
            <h2>Try the visitor chat</h2>
            <p>Send a message from the chat widget. Open the support inbox in a second tab to join the conversation.</p>
        </section>
        <Script src="/chatbot.js" strategy="afterInteractive" data-support-backend="/" data-agent="Eric" data-color="#155a70" />
    </>;
}
