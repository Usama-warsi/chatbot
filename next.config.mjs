/** @type {import('next').NextConfig} */
const nextConfig = {
    // Allow development assets and live reload through the chat reverse proxy.
    allowedDevOrigins: ["chat.cynnstudios.com"],
    outputFileTracingIncludes: { "/chatbot.js": ["./chatbot.js"] },
    async redirects() {
        return [{ source: "/embed-test2.html", destination: "/", permanent: false }];
    }
};

export default nextConfig;
