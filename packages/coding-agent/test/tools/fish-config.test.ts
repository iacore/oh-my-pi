import { describe, expect, it } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { executeBash } from "@oh-my-pi/pi-coding-agent/exec/bash-executor";
import type { ToolSession } from "@oh-my-pi/pi-coding-agent/tools";
import { createFishTool, resolveFishShell } from "@oh-my-pi/pi-coding-agent/tools/fish";
import type { ShellConfig } from "@oh-my-pi/pi-utils/procmgr";

const fish = resolveFishShell();

/** The minimum a BashTool call touches, matching the tools suite's test session. */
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

describe.skipIf(fish === undefined)("fish shell dialect", () => {
	it("parses the command with fish and loads the user's startup files", async () => {
		if (!fish) throw new Error("unreachable");
		const home = fs.mkdtempSync(path.join(os.tmpdir(), "omp-fish-home-"));
		const configDir = path.join(home, "fish");
		try {
			fs.mkdirSync(path.join(configDir, "conf.d"), { recursive: true });
			fs.mkdirSync(path.join(configDir, "functions"), { recursive: true });
			fs.writeFileSync(path.join(configDir, "config.fish"), "set -gx OMP_FISH_FROM_CONFIG yes\n");
			fs.writeFileSync(path.join(configDir, "conf.d", "omp.fish"), "set -gx OMP_FISH_FROM_CONFD yes\n");
			fs.writeFileSync(
				path.join(configDir, "functions", "omp_probe.fish"),
				"function omp_probe\n  echo config-function-ran\nend\n",
			);

			const shellOverride: ShellConfig = {
				shell: fish.shell,
				args: ["-c"],
				env: { ...fish.env, HOME: home, XDG_CONFIG_HOME: home },
				prefix: "",
			};
			// Fish-only syntax: bash rejects `set -l`, so anything printed proves fish parsed the line.
			const result = await executeBash(
				"set -l probe ok; echo $probe; echo $OMP_FISH_FROM_CONFIG; echo $OMP_FISH_FROM_CONFD; omp_probe",
				{
					shellOverride,
					minimize: false,
					timeout: 30_000,
				},
			);
			expect(result.exitCode).toBe(0);
			expect(result.output).toContain("ok");
			expect(result.output).toContain("config-function-ran");
			expect(result.output.match(/yes/g)).toHaveLength(2);
		} finally {
			fs.rmSync(home, { recursive: true, force: true });
		}
	});

	it("runs the tool's own calls in fish, not the embedded bash engine", async () => {
		const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "omp-fish-tool-"));
		try {
			const tool = createFishTool(fishToolSession(cwd));
			if (!tool) throw new Error("unreachable");
			const result = await tool.execute("fish-call", { command: "set -l probe fish-only; echo $probe" });
			const text = result.content
				.filter(block => block.type === "text")
				.map(block => block.text ?? "")
				.join("\n");
			expect(text).toContain("fish-only");
		} finally {
			fs.rmSync(cwd, { recursive: true, force: true });
		}
	});
});
