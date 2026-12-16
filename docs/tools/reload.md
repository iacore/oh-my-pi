# reload

> Reload the current session like the `/reload` command.

## Source

- Entry: `packages/coding-agent/src/tools/reload.ts`
- Session hook: `packages/coding-agent/src/session/agent-session.ts` (`reloadPluginState`)
- Session wiring: `packages/coding-agent/src/sdk.ts` (`toolSession.reloadPluginState`)
- Slash command of the same scope: `packages/coding-agent/src/slash-commands/builtin-marketplace.ts` (`reloadTuiPluginState`)

## Registration / Visibility

- Tool metadata: `approval = "read"`, `strict = true`, `loadMode = "essential"`. Execution is single-shot and emits no progress updates.
- The SDK wires `ToolSession.reloadPluginState` on every session it creates; `ReloadTool.createIf` returns `null` without it (for example a standalone `ToolSession` in tests).
- Allowed only in top-level sessions: `taskDepth === 0` and not an advisor. Subagents may still receive it through an explicit requested-tools list only when the same gate allows them, which it does not.

## Inputs

No fields: the schema is an empty object.

## Outputs

- `content[0].text`: the `/reload` confirmation line, followed, when this session owns an MCP manager, by `MCP: <N> tools from <M> servers.` and one `  <server>: <error>` line per connection error.
- `details`:
   - `mcpServers: string[]` — connected server names after reload, empty when the session has no owned manager or MCP is disabled.
   - `mcpTools: number` — loaded MCP tool count after reload.
   - `mcpErrors: Array<{ server: string; error: string }>` — connection errors after reload.

## Flow

1. `AgentSession.reloadPluginState()` resolves the active project registry path and calls `clearPluginRootsAndCaches(...)`, invalidating plugin-root discovery caches.
2. It calls `refreshAgentDiscovery(cwd, effectiveExtensionRoots)` so task-agent definitions are rediscovered.
3. `refreshSkillsAndCommands()` resets the capability cache, reloads skills and file slash commands, rebuilds the base prompt, and notifies command-metadata listeners (the TUI autocomplete rebuilds from that notification).
4. `reloadMCPServers()` reconnects every configured MCP server the session owns and rebinds the session's MCP tools; unknown/disabled managers resolve `undefined`.
5. `reloadSystemPrompt()` re-resolves prompt files (`SYSTEM.md`, `SYSTEM_TEMPLATE.md`, `APPEND_SYSTEM.md`, CLI prompt paths) and rebuilds the base system prompt.
6. The tool formats the MCP result and returns.

## Side Effects

- Session state: capability cache reset, skills and slash-command list replaced, base system prompt rebuilt, task-agent discovery refreshed, owned MCP servers reconnected and MCP tools rebound.
- Filesystem: reads prompt files, skills, commands, agent definitions, and MCP config; writes nothing.
- Network: the MCP reconnect performs whatever server connections the configured servers require.
- Not reloaded: extension modules, hooks, and registered extension tools stay as loaded at session creation.

## Limits & Caps

- Top-level sessions only; unavailable in subagents and advisors.
- MCP reconnect affects only a manager the session owns; borrowed or disabled MCP returns `undefined`.
- Calling mid-turn is safe for tool registration and prompt state; the rebuilt prompt and any newly mounted MCP tools take effect on the next model call, and the slash-command metadata notification reaches the TUI immediately.

## Errors

- `This session cannot reload its plugin state` when the tool is executed after its hook disappears (not expected through normal creation).
- Failures from discovery, skill/command reload, MCP reconnect, or prompt re-resolution propagate to the tool result as errors.

## Notes

- Shares the reload scope documented for `/reload`. Extension hooks, tools, and modules are not rebuilt; changing them still requires restarting omp.
