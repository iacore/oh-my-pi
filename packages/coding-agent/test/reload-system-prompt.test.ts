import { afterEach, beforeEach, describe, expect, it, type Mock, spyOn } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { AuthStorage } from "@oh-my-pi/pi-ai";
import { closeModelCache } from "@oh-my-pi/pi-catalog/model-cache";
import { clearCache as clearFsCache } from "@oh-my-pi/pi-coding-agent/capability/fs";
import { parseArgs } from "@oh-my-pi/pi-coding-agent/cli/args";
import { ModelRegistry } from "@oh-my-pi/pi-coding-agent/config/model-registry";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { buildSessionOptions } from "@oh-my-pi/pi-coding-agent/main";
import type { AgentSession } from "@oh-my-pi/pi-coding-agent/session/agent-session";
import { SessionManager } from "@oh-my-pi/pi-coding-agent/session/session-manager";
import { __resetDirsFromEnvForTests, CONFIG_DIR_NAME, getProjectDir, setProjectDir, TempDir } from "@oh-my-pi/pi-utils";
import { restoreEnvValue } from "./helpers/settings-test-state";
import { LeanSessionKit } from "./helpers/sdk-lean-session";

const promptText = (session: AgentSession) => session.systemPrompt.join("\n");

describe("CLI system prompt reload callback", () => {
	let tempDir: TempDir;
	let home: string;
	let cwd: string;
	let homedirSpy: Mock<typeof os.homedir>;
	let previousHome: string | undefined;
	let previousUserProfile: string | undefined;
	let previousAgentDirEnv: string | undefined;
	let originalProjectDir: string;

	beforeEach(async () => {
		tempDir = TempDir.createSync("omp-system-prompt-reload-");
		home = tempDir.join("home");
		cwd = tempDir.join("project");
		await fs.mkdir(home, { recursive: true });
		await fs.mkdir(path.join(cwd, CONFIG_DIR_NAME), { recursive: true });
		previousHome = process.env.HOME;
		previousUserProfile = process.env.USERPROFILE;
		previousAgentDirEnv = process.env.PI_CODING_AGENT_DIR;
		homedirSpy = spyOn(os, "homedir").mockReturnValue(home);
		process.env.HOME = home;
		process.env.USERPROFILE = home;
		restoreEnvValue("PI_CODING_AGENT_DIR", undefined);
		__resetDirsFromEnvForTests();
		clearFsCache();
		originalProjectDir = getProjectDir();
		setProjectDir(cwd);
	});

	afterEach(() => {
		setProjectDir(originalProjectDir);
		homedirSpy.mockRestore();
		if (previousHome === undefined) delete process.env.HOME;
		else process.env.HOME = previousHome;
		if (previousUserProfile === undefined) delete process.env.USERPROFILE;
		else process.env.USERPROFILE = previousUserProfile;
		restoreEnvValue("PI_CODING_AGENT_DIR", previousAgentDirEnv);
		__resetDirsFromEnvForTests();
		clearFsCache();
		tempDir.removeSync();
	});

	async function buildCliOptions() {
		const authStorage = await AuthStorage.create(tempDir.join("auth.db"));
		authStorage.keys.setRuntime("openai", "test-key");
		const modelRegistry = new ModelRegistry(authStorage, tempDir.join("models.yml"));
		const settings = Settings.isolated({
			"task.isolation.enabled": false,
			"task.enableLsp": false,
			"advisor.enabled": false,
			"compaction.enabled": false,
			"retry.enabled": false,
		});
		try {
			return await buildSessionOptions(
				parseArgs(["--cwd", cwd]),
				[],
				SessionManager.inMemory(cwd),
				modelRegistry,
				settings,
			);
		} finally {
			authStorage.close();
			closeModelCache();
		}
	}

	it("re-reads APPEND_SYSTEM.md when the reloader runs", async () => {
		const appendPath = path.join(cwd, CONFIG_DIR_NAME, "APPEND_SYSTEM.md");
		await Bun.write(appendPath, "FIRST_APPEND");
		const options = await buildCliOptions();
		expect(options.appendSystemPrompt).toBe("FIRST_APPEND");
		expect(options.reloadSystemPromptInputs).toBeDefined();

		await Bun.write(appendPath, "SECOND_APPEND");
		const refreshed = await options.reloadSystemPromptInputs!(cwd);
		expect(refreshed.appendSystemPrompt).toBe("SECOND_APPEND");
	});

	it("discovers a newly created APPEND_SYSTEM.md and clears it after removal", async () => {
		const appendPath = path.join(cwd, CONFIG_DIR_NAME, "APPEND_SYSTEM.md");
		const options = await buildCliOptions();
		expect(options.appendSystemPrompt).toBeUndefined();
		expect(options.reloadSystemPromptInputs).toBeDefined();

		await Bun.write(appendPath, "NEW_APPEND");
		const created = await options.reloadSystemPromptInputs!(cwd);
		expect(created.appendSystemPrompt).toBe("NEW_APPEND");

		await fs.rm(appendPath);
		const removed = await options.reloadSystemPromptInputs!(cwd);
		expect(removed.appendSystemPrompt).toBeUndefined();
	});
});

describe("AgentSession.reloadSystemPrompt", () => {
	it("rebuilds the base prompt from refreshed prompt inputs", async () => {
		await using kit = new LeanSessionKit("pi-system-prompt-reload-", { keys: ["openai"] });
		const session = await kit.start({
			appendSystemPrompt: "FIRST_APPEND",
			reloadSystemPromptInputs: async () => ({ appendSystemPrompt: "SECOND_APPEND" }),
		});
		await session.refreshBaseSystemPrompt();
		expect(promptText(session)).toContain("FIRST_APPEND");

		await session.reloadSystemPrompt();

		const refreshed = promptText(session);
		expect(refreshed).toContain("SECOND_APPEND");
		expect(refreshed).not.toContain("FIRST_APPEND");
	});

	it("clears a stale prompt input when the reloader returns undefined", async () => {
		await using kit = new LeanSessionKit("pi-system-prompt-clear-", { keys: ["openai"] });
		let reloads = 0;
		const session = await kit.start({
			appendSystemPrompt: "STALE_APPEND",
			reloadSystemPromptInputs: async () => {
				reloads++;
				return {};
			},
		});
		await session.refreshBaseSystemPrompt();
		expect(promptText(session)).toContain("STALE_APPEND");

		await session.reloadSystemPrompt();

		expect(reloads).toBe(1);
		expect(promptText(session)).not.toContain("STALE_APPEND");
	});
});
