# Skill Registry

**Delegator use only.** Any agent that launches sub-agents reads this registry to resolve compact rules, then injects them directly into sub-agent prompts. Sub-agents do NOT read this registry or individual SKILL.md files.

See `_shared/skill-resolver.md` for the full resolution protocol.

## User Skills

| Trigger | Skill | Path |
|---------|-------|------|
| When creating a pull request, opening a PR, or preparing changes for review. | branch-pr | /home/ferenoch/.config/opencode/skills/branch-pr/SKILL.md |
| Contextos de arquitectura backend, seguridad, diseño UI/UX, database, testing, workflows de desarrollo, y más de 150 dominios especializados. | copilot-bridge | /home/ferenoch/.config/opencode/skills/copilot-bridge/SKILL.md |
| Cuando se delega trabajo a sub-agentes en fases SDD. | dynamic-model-selector | /home/ferenoch/.config/opencode/skills/dynamic-model-selector/SKILL.md |
| When writing Go tests, using teatest, or adding test coverage. | go-testing | /home/ferenoch/.config/opencode/skills/go-testing/SKILL.md |
| When creating a GitHub issue, reporting a bug, or requesting a feature. | issue-creation | /home/ferenoch/.config/opencode/skills/issue-creation/SKILL.md |
| When user says "judgment day", "judgment-day", "review adversarial", "dual review", "doble review", "juzgar", "que lo juzguen". | judgment-day | /home/ferenoch/.config/opencode/skills/judgment-day/SKILL.md |
| "set up OpenRouter", "use OpenRouter SDK", "add OpenRouter", "configure OpenRouter provider", "@openrouter/agent" | openrouter-typescript-sdk | /home/ferenoch/.config/opencode/skills/openrouter-typescript-sdk/SKILL.md |
| When user asks to create a new skill, add agent instructions, or document patterns for AI. | skill-creator | /home/ferenoch/.config/opencode/skills/skill-creator/SKILL.md |

## Compact Rules

Pre-digested rules per skill. Delegators copy matching blocks into sub-agent prompts as `## Project Standards (auto-resolved)`.

### branch-pr
- Every PR MUST link an approved issue.
- Every PR MUST have exactly one `type:*` label.
- Automated checks must pass before merge.
- Branch names MUST match `type/description` using lowercase `a-z0-9._-`.
- PR body MUST include `Closes/Fixes/Resolves #N` plus summary, changes table, and test plan.

### copilot-bridge
- When a task enters a specialized domain, load the matching Copilot agent context before advising.
- Map the domain to the most relevant agent first; expand only if the first agent is insufficient.
- Apply agent patterns to the current project context instead of copying them blindly.
- Use the bridge for backend, security, database, testing, workflows, UI/UX, and other specialist domains.
- Keep recommendations grounded in the code and architecture actually present in the repo.

### dynamic-model-selector
- Default SDD model choice follows the phase matrix defined by the skill.
- Escalate to a stronger reasoning model when architecture, security, debugging, or high-risk refactors appear.
- Optimize for quality vs speed vs cost instead of always using the largest model.
- Treat high-complexity tasks as exceptions that justify escalation.
- Keep the selected model aligned with the current SDD phase and risk profile.

### go-testing
- Prefer table-driven tests for multiple cases and edge conditions.
- Test Bubbletea model state transitions directly through `Update()` when applicable.
- Use teatest for interactive TUI flows and golden files for rendered output.
- Separate pure unit tests from integration-style tests and use `t.TempDir()` for filesystem isolation.
- Cover success and error paths explicitly.

### issue-creation
- Blank issues are disabled; always use the bug or feature template.
- New issues automatically get `status:needs-review`.
- A maintainer MUST add `status:approved` before any PR is opened.
- Questions belong in Discussions, not Issues.
- Search for duplicates before creating a new issue.

### judgment-day
- Resolve relevant skills from the registry before launching judges.
- Launch two blind judges in parallel; neither judge knows about the other.
- Confirmed findings are those reported by both judges; suspects require triage.
- Fix confirmed issues with a separate fix agent, then re-judge.
- Do not declare approval until the convergence rules in the skill are satisfied.

### openrouter-typescript-sdk
- Install `@openrouter/sdk` and initialize the client with the OpenRouter API key.
- Prefer `callModel()` as the primary typed interface.
- Define tools with Zod schemas for validated input/output.
- Add stop conditions to control cost and runaway multi-turn loops.
- Handle provider errors explicitly, especially 401, 402, 429, and 503.

### skill-creator
- Create a skill only for reusable patterns or workflows, not one-off tasks.
- Follow the standard `skills/{skill-name}/SKILL.md` structure and complete frontmatter.
- Put critical rules first and keep examples minimal and focused.
- Use `assets/` for templates and `references/` for local documentation links.
- Register the skill in the project agent index after creation.

## Project Conventions

| File | Path | Notes |
|------|------|-------|
| — | — | No project convention files detected yet in the empty workspace. |

Read the convention files listed above for project-specific patterns and rules. All referenced paths have been extracted — no need to read index files to discover more.
