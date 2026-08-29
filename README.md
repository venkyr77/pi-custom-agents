# Pi Custom Agents

Pi Custom Agents is a Pi extension. It loads one custom agent when Pi starts.
It reapplies the agent when Pi reloads or changes sessions.

The extension reads agent files from these directories:

- `<project>/.pi/custom-agents`
- `${XDG_CONFIG_HOME}/.pi/custom-agents`

If `XDG_CONFIG_HOME` is not set, the extension uses
`${HOME}/.config/.pi/custom-agents` for user agent files. A project agent file
overrides a user agent file with the same name. The JSON file name is the agent
name.

## Use

Create an agent file such as `.pi/custom-agents/reviewer.json`:

```json
{
  "prompt": "Review the code and report defects.",
  "model": {
    "provider": "anthropic",
    "id": "claude-sonnet-4-5"
  },
  "thinkingLevel": "high",
  "tools": ["read", "grep"],
  "skills": [".agents/skills/code-review/SKILL.md"]
}
```

### Install from GitHub

Install the extension as a Pi package:

```bash
pi install git:github.com/venkyr77/pi-custom-agents
```

Start Pi with an agent:

```bash
pi --agent reviewer
```

### With Nix

Build the extension:

```bash
nix build
```

Start Pi from the project root:

```bash
pi --extension ./result/index.js --agent reviewer
```

### Without Nix

Install Node.js 22 and npm. Install the dependencies and build the extension:

```bash
npm ci
npm run build
```

Start Pi from the project root:

```bash
pi --extension ./dist/index.js --agent reviewer
```

## Agent specification

| Field | Required | Type | Purpose |
| --- | --- | --- | --- |
| `prompt` | Yes | String | Adds the agent instructions to the system prompt. |
| `model` | No | Object | Selects a model by `provider` and `id`. |
| `thinkingLevel` | No | String | Sets the Pi thinking level. |
| `tools` | No | String array | Replaces the active tool list. |
| `skills` | No | String array | Adds skill files to the current Pi skills. |

The `model.provider` and `model.id` values must not be empty.

The `thinkingLevel` value must be one of these values:

```text
off
minimal
low
medium
high
xhigh
max
```

Tool names must match tools that Pi provides. An empty `tools` array disables
all tools.

Skill paths can be absolute or relative. Pi resolves relative paths from the
project root. Each path must identify an existing file.

Pi keeps its current model, thinking level, and tools when the related fields
are absent.

The extension rejects unknown fields, empty values, and duplicate list items.
