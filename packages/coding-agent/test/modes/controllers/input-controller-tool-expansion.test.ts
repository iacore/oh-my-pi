import { describe, expect, it, vi } from "bun:test";
import { KeybindingsManager } from "@oh-my-pi/pi-coding-agent/config/keybindings/keybindings";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { InputController } from "@oh-my-pi/pi-coding-agent/modes/controllers/input-controller";
import { cfgDisplayToolActivity } from "@oh-my-pi/pi-coding-agent/modes/settings";
import { cfgHideThinkingBlock } from "@oh-my-pi/pi-coding-agent/session/settings";
import type { InteractiveModeContext } from "@oh-my-pi/pi-coding-agent/modes/types";

describe("InputController tool output expansion", () => {
	it.each([
		["flips the reactive expansion flag", "detailed", true, "Tool output expansion: enabled"],
		["does not expand hidden tool activity and explains why", "hidden", false, expect.stringContaining("/settings")],
	])("%s", (_name, toolActivity, expanded, status) => {
		const showStatus = vi.fn();
		const ctx = {
			toolActivity,
			toolOutputExpanded: false,
			keybindings: KeybindingsManager.inMemory(),
			showStatus,
		} as unknown as InteractiveModeContext;
		new InputController(ctx).toggleToolOutputExpansion();
		expect(ctx.toolOutputExpanded).toBe(expanded);
		expect(showStatus).toHaveBeenCalledWith(status);
	});
});

describe("InputController combined detail fold", () => {
	it("folds thinking and tool detail together, persists both, and unfolds back", () => {
		const settings = Settings.isolated();
		const replayHistory = vi.fn();
		const showStatus = vi.fn();
		const ctx = {
			toolActivity: "detailed",
			toolOutputExpanded: true,
			hideThinkingBlock: false,
			viewSession: { thinkingLevel: "high" },
			settings,
			shell: { host: { replayHistory } },
			showStatus,
		} as unknown as InteractiveModeContext;
		const controller = new InputController(ctx);

		controller.toggleDetailFold();
		expect(ctx.hideThinkingBlock).toBe(true);
		expect(ctx.toolActivity).toBe("concise");
		expect(ctx.toolOutputExpanded).toBe(false);
		expect(cfgHideThinkingBlock.get(settings)).toBe(true);
		expect(cfgDisplayToolActivity.get(settings)).toBe("concise");
		expect(showStatus).toHaveBeenLastCalledWith("Details: folded");

		controller.toggleDetailFold();
		expect(ctx.hideThinkingBlock).toBe(false);
		expect(ctx.toolActivity).toBe("detailed");
		expect(ctx.toolOutputExpanded).toBe(true);
		expect(showStatus).toHaveBeenLastCalledWith("Details: expanded");
	});
});

describe("InputController tool activity cycle", () => {
	it("cycles detailed, concise and hidden, persisting each, rebuilding scrollback and folding tools", () => {
		const settings = Settings.isolated();
		const replayHistory = vi.fn();
		const showStatus = vi.fn();
		const ctx = {
			toolActivity: "detailed",
			settings,
			shell: { host: { replayHistory } },
			showStatus,
		} as unknown as InteractiveModeContext;
		const controller = new InputController(ctx);

		for (const [index, mode] of (["concise", "hidden", "detailed"] as const).entries()) {
			ctx.toolOutputExpanded = true;
			controller.cycleToolActivity();
			expect(ctx.toolActivity).toBe(mode);
			expect(cfgDisplayToolActivity.get(settings)).toBe(mode);
			expect(ctx.toolOutputExpanded).toBe(false);
			expect(replayHistory).toHaveBeenCalledTimes(index + 1);
			expect(showStatus).toHaveBeenLastCalledWith(`Tool activity: ${mode}`);
		}
	});
});
