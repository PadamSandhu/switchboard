module.exports = {
  reactStrictMode: true,
  async rewrites() {
    const apiBase = process.env.SWITCHBOARD_API_URL || "http://127.0.0.1:4100";
    return [
      {
        source: "/api/:path*",
        destination: `${apiBase}/api/:path*`
      }
    ];
  }
};
