import localFont from "next/font/local";
import "../support.css";
import { TooltipLayer } from "./ui/client";

const manrope = localFont({
    src: "./fonts/manrope-latin.woff2",
    weight: "200 800",
    display: "swap",
    variable: "--font-manrope"
});

export const metadata = {
    title: "Cynn Chat | Cynn Studios",
    description: "Live chat and support conversations",
    icons: { icon: "/favicon-c.png" }
};

// Applies the saved theme before the first paint so the page never flashes the other palette.
const themeScript = 'try{var t=localStorage.getItem("cynn-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}';

export default function Layout({ children }) {
    return <html lang="en" className={manrope.variable} suppressHydrationWarning>
        <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
        <body>{children}<TooltipLayer /></body>
    </html>;
}
