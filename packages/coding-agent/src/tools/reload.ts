import { type } from "@oh-my-pi/omptype";
import type { AgentTool, AgentToolResult } from "@oh-my-pi/pi-agent-core";
import type { ToolSession } from "./registry";

const reloadSchema = type({});

export interface ReloadDetails {
	mcpServers: string[];
	mcpTools: number;
	mcpErrors: Array<{ server: string; error: string }>;
}

/**
 * Same scope as the `/reload` slash command: re-read prompt files and rebuild the
 * base system prompt, rediscovers task agents, skills and slash commands, and
 * reconnects the MCP servers this session owns. Extension tools and hooks are not
 * reloaded; they still need a restart.
 */
export class ReloadTool implements AgentTool<typeof reloadSchema, ReloadDetails> {
	readonly name = "reload";
	readonly approval = "read" as const;
	readonly label = "Reload";
	readonly description =
		"Reload the current session like the `/reload` command: re-read prompt files and rebuild the system prompt, " +
		"rediscover skills, slash commands, and task agents, and reconnect MCP servers. " +
		"Extension hooks and tools are unchanged; restart omp to apply their changes.";
	readonly parameters = reloadSchema;
	readonly strict = true;
	readonly loadMode = "essential" as const;
	readonly summary = "Reload system prompt, skills, commands, agents, and MCP servers";

	constructor(private readonly session: ToolSession) {}

	static createIf(session: ToolSession): ReloadTool | null {
		if ((session.taskDepth ?? 0) !== 0 || session.advisor === true) return null;
		return session.reloadPluginState ? new ReloadTool(session) : null;
	}

	async execute(): Promise<AgentToolResult<ReloadDetails>> {
		const reload = this.session.reloadPluginState;
		if (!reload) throw new Error("This session cannot reload its plugin state");
		const mcp = await reload();
		const mcpServers = mcp?.connectedServers ?? [];
		const mcpTools = mcp?.tools.length ?? 0;
		const mcpErrors = [...(mcp?.errors ?? [])].map(([server, error]) => ({ server, error }));
		const lines = [
			"Reloaded the system prompt, skills, slash commands, task agents, and MCP servers. Extension hooks and tools are unchanged; restart omp to apply their changes.",
		];
		if (mcp) {
			lines.push(
				`MCP: ${mcpTools} tool${mcpTools === 1 ? "" : "s"} from ${mcpServers.length} server${mcpServers.length === 1 ? "" : "s"}.`,
			);
			for (const { server, error } of mcpErrors) lines.push(`  ${server}: ${error}`);
		}
		return {
			content: [{ type: "text", text: lines.join("\n") }],
			details: { mcpServers, mcpTools, mcpErrors },
		};
	}
}
