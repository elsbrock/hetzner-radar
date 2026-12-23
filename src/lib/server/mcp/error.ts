/** An error whose message is written for the MCP client. Any other error stays in the log. */
export class ToolError extends Error {
	override name = 'ToolError';
}
