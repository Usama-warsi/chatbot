export default {
    outputFileTracingIncludes: { "/chatbot.js": ["./chatbot.js"] },
    async redirects() {
        return [{ source: "/embed-test2.html", destination: "/", permanent: false }];
    }
};
