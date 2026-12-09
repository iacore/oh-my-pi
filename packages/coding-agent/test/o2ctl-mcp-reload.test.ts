/**
 * `o2ctl mcp reload` is the agent-facing half of `/reload`: it must run the session's own
 * MCP reconnect (so the next request sees the new tool list) and report what came back.
 */
import { describe, expect, test, vi } from "bun:test";
import { runMcpCommand } from "@oh-my-pi/pi-coding-agent/o2ctl/mcp";
import type { ToolSession } from "@oh-my-pi/pi-coding-agent/tools";

const request = {} as never;
const signal = undefined;

describe("o2ctl mcp reload", () => {
	test("reconnects through the session hook and reports servers, tools and errors", async () => {
		const reloadMCP = vi.fn(async () => ({
			tools: [{ name: "a" }, { name: "b" }],
			errors: new Map([["broken", "connection refused"]]),
			connectedServers: ["good"],
			exaApiKeys: [],
		}));
		const session = { mcpManager: {}, reloadMCP } as unknown as ToolSession;

		const result = await runMcpCommand(session, ["reload"], request, signal);

		expect(result.exitCode).toBe(0);
		expect(reloadMCP).toHaveBeenCalledTimes(1);
		expect(result.stdout).toContain("reloaded 2 tools from 1 server");
		expect(result.stdout).toContain("broken: connection refused");
	});

	test("refuses when the session does not own its manager", async () => {
		const session = { mcpManager: {} } as unknown as ToolSession;

		await expect(runMcpCommand(session, ["reload"], request, signal)).rejects.toThrow(/does not own/);
	});
});
