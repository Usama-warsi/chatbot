import localFont from "next/font/local";
import "../support.css";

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

export default function Layout({ children }) {
    return <html lang="en" className={manrope.variable}><body>{children}</body></html>;
}
