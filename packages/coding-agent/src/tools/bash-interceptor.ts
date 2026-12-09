/**
 * Bash intent interceptor - redirects common shell patterns to proper tools.
 *
 * When an LLM calls bash with patterns like `grep`, `cat`, `find`, etc.,
 * this interceptor provides helpful error messages directing them to use
 * the specialized tools instead.
 */
import {
	extractFlatShellCommandSegments,
	tokenizeShellSegments,
	withoutLeadingEnvironmentAssignments,
} from "./shell-tokenize";
import type { Settings } from "../config/settings";
import {
	type BashInterceptorRule,
	cfgBashInterceptorEnabled,
	cfgBashInterceptorPatterns,
	DEFAULT_BASH_INTERCEPTOR_RULES,
} from "../exec/settings";

export interface InterceptionResult {
	/** If true, the bash command should be blocked */
	block: boolean;
	/** Error message to return instead of executing */
	message?: string;
	/** Suggested tool to use instead */
	suggestedTool?: string;
}

/**
 * Compile bash interceptor rules into regexes, skipping invalid patterns.
 */
function compileRules(rules: BashInterceptorRule[]): Array<{ rule: BashInterceptorRule; regex: RegExp }> {
	const compiled: Array<{ rule: BashInterceptorRule; regex: RegExp }> = [];
	for (const rule of rules) {
		const flags = rule.flags ?? "";
		try {
			compiled.push({ rule, regex: new RegExp(rule.pattern, flags) });
		} catch {
			// Skip invalid regex patterns
		}
	}
	return compiled;
}

/**
 * Candidate command texts to match against the rules: the whole command plus every flat
 * segment, with and without leading environment assignments. Piped-stdin segments are
 * included and flagged; {@link checkBashInterception} decides which rules may match them.
 */
interface InterceptionCandidate {
	/** Candidate command text: the whole command, or one flat segment. */
	text: string;
	/** True when the candidate is a pipeline stage consuming the previous stage's stdout. */
	pipedStdin: boolean;
}

function interceptionCandidates(command: string): InterceptionCandidate[] {
	const candidates: InterceptionCandidate[] = [{ text: command.trim(), pipedStdin: false }];
	for (const segment of extractFlatShellCommandSegments(command)) {
		candidates.push({ text: segment.text, pipedStdin: segment.pipedStdin });
		const withoutAssignments = withoutLeadingEnvironmentAssignments(segment.text);
		if (withoutAssignments) candidates.push({ text: withoutAssignments, pipedStdin: segment.pipedStdin });
	}
	return candidates;
}

/**
 * Check if a bash command should be intercepted.
 *
 * @param command The bash command to check
 * @param availableTools Set of tool names that are available
 * @returns InterceptionResult indicating if the command should be blocked
 */
export function checkBashInterception(
	command: string,
	availableTools: string[],
	rules: BashInterceptorRule[] = DEFAULT_BASH_INTERCEPTOR_RULES,
	originalCommand = command,
	shellName?: string,
): InterceptionResult {
	const compiled = compileRules(rules);
	const candidates = interceptionCandidates(command);

	for (const { rule, regex } of compiled) {
		// A dialect-specific rule never fires through a caller that does not name the shell.
		if (rule.shells !== undefined && (shellName === undefined || !rule.shells.includes(shellName))) continue;
		// Only block if the suggested tool is actually available
		if (!availableTools.includes(rule.tool)) {
			continue;
		}

		// A pipeline stage consuming piped stdin is only a candidate for `read`-tool
		// rules: `… | tail -5` still gets read-tool guidance, while a search consumer
		// (`… | grep PAT`) stays exempt, per the documented contract.
		const allowsPipedStdin = rule.tool === "read";

		for (const candidate of candidates) {
			if (candidate.pipedStdin && !allowsPipedStdin) continue;
			// A configured global or sticky regex carries state across calls.
			regex.lastIndex = 0;
			if (regex.test(candidate.text)) {
				return {
					block: true,
					message: `Blocked: ${rule.message}\n\nOriginal command: ${originalCommand}`,
					suggestedTool: rule.tool,
				};
			}
		}
	}

	return { block: false };
}

/** Whether the first simple command of `command` is a session tool command. */
function startsWithToolCommand(command: string, names: ReadonlySet<string>): boolean {
	const first = tokenizeShellSegments(command)[0]?.[0];
	return first !== undefined && names.has(first);
}

/**
 * The configured interceptor's hit for a shell command, or undefined when it may run. Same
 * checks as {@link bashInterception}, but keeps the suggested tool that a redirect needs.
 */
export function bashInterceptionResult(
	settings: Settings,
	rawCommand: string,
	command: string,
	name: string | undefined,
	toolNames: string[],
	toolCommands: ReadonlySet<string>,
	shellName?: string,
): InterceptionResult | undefined {
	if (!cfgBashInterceptorEnabled.get(settings)) return undefined;
	const rules = cfgBashInterceptorPatterns.get(settings).filter(rule => !name || rule.tool !== "bash");
	for (const commandToCheck of rawCommand === command ? [command] : [rawCommand, command]) {
		if (startsWithToolCommand(commandToCheck, toolCommands)) continue;
		const interception = checkBashInterception(commandToCheck, toolNames, rules, rawCommand, shellName);
		if (interception.block) return interception;
	}
	return undefined;
}

/**
 * The configured interceptor's message for a shell command (bash tool and eval `sh()`), or
 * undefined when it may run. Checks the raw command and the one after a leading `cd … &&`
 * (`command`) so the wrapper hides neither shell-navigation rules nor the dedicated-tool command.
 * A command led by a session tool command is that tool's own call and is never intercepted.
 * `name` set (a bash service) drops rules redirecting to `bash` itself.
 */
export function bashInterception(
	settings: Settings,
	rawCommand: string,
	command: string,
	name: string | undefined,
	toolNames: string[],
	toolCommands: ReadonlySet<string>,
	shellName?: string,
): string | undefined {
	const interception = bashInterceptionResult(
		settings,
		rawCommand,
		command,
		name,
		toolNames,
		toolCommands,
		shellName,
	);
	return interception?.message ?? (interception?.block ? "Command blocked" : undefined);
}
