// Streamable HTTP alias of /mcp. Unlike /mcp, this path never collides with the
// website's /mcp marketing page, so Claude and Codex can use it on any host.
// Tokens are bound to MCP_PUBLIC_URL; set it to this URL to make it canonical.
export { GET, POST, DELETE } from "../../mcp/route";

export const runtime = "nodejs";
export const maxDuration = 180;
