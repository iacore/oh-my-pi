import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { buildSystemPrompt } from "@oh-my-pi/pi-coding-agent/system-prompt";
import type { ToolSession } from "@oh-my-pi/pi-coding-agent/tools";
import { createFishTool, resolveFishShell } from "@oh-my-pi/pi-coding-agent/tools/fish";
import { WaitTool } from "@oh-my-pi/pi-coding-agent/tools/wait";
import { cleanupTempHome } from "./helpers/temp-home-cleanup";

const fish = resolveFishShell();
const BASH = /bash/i;

/** The tools a fish session offers instead of `bash`. */
const FISH_SESSION_TOOLS = [
	"read",
	"write",
	"edit",
	"grep",
	"glob",
	"find",
	"wait",
	"todo",
	"ask",
	"task",
	"eval",
	"fish",
];

/** The minimum a tool's description reads, matching the tools suite's test session. */
function fishToolSession(cwd: string): ToolSession {
	return {
		cwd,
		hasUI: false,
		getSessionFile: () => path.join(cwd, "session.jsonl"),
		getSessionSpawns: () => "*",
		getArtifactsDir: () => path.join(cwd, "session"),
		settings: Settings.isolated(),
	} as ToolSession;
}

describe("a fish session's prompt", () => {
	let tempDir = "";
	let tempHomeDir = "";
	let originalHome: string | undefined;
	let projectDir = "";

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-fish-prompt-"));
		tempHomeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-fish-prompt-home-"));
		originalHome = process.env.HOME;
		process.env.HOME = tempHomeDir;
		projectDir = path.join(tempDir, "project");
	});

	afterEach(cleanupTempHome(() => ({ tempDir, tempHomeDir, originalHome })));

	it("names the shell tool it offers, never the disabled bash tool", async () => {
		// A model told to call `bash` in a session without that tool spends a turn on "Tool not found".
		const { systemPrompt } = await buildSystemPrompt({
			cwd: projectDir,
			contextFiles: [],
			skills: [],
			rules: [],
			toolNames: FISH_SESSION_TOOLS,
			tools: new Map(),
			workspaceTree: { rootPath: projectDir, rendered: "", truncated: false, totalLines: 0, agentsMdFiles: [] },
		});
		const text = systemPrompt.join("\n\n");
		expect(text).not.toMatch(BASH);
		expect(text).toContain("fish");
	});

	it.skipIf(fish === undefined)("describes the fish and wait tools without naming bash", () => {
		const session = fishToolSession(projectDir);
		const shell = createFishTool(session);
		if (!shell) throw new Error("unreachable");
		expect(shell.description).not.toMatch(BASH);
		expect(shell.description).toContain("fish");
		// The wait tool points at an async shell watcher; that hint must name the session's shell.
		expect(new WaitTool(session).description).not.toMatch(BASH);
	});
});
