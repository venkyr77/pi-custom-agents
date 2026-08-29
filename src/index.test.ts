import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
  BeforeAgentStartEvent,
  BeforeAgentStartEventResult,
  ExtensionAPI,
  ExtensionContext,
  SessionStartEvent,
  ToolInfo,
} from "@earendil-works/pi-coding-agent";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AgentSpec } from "./agent-spec.js";
import customAgentsExtension from "./index.js";

type FlagOptions = Parameters<ExtensionAPI["registerFlag"]>[1];
type PiModel = Parameters<ExtensionAPI["setModel"]>[0];
type PiThinkingLevel = Parameters<ExtensionAPI["setThinkingLevel"]>[0];
type ResourcesDiscoverHandler = (
  event: AgentResourcesDiscoverEvent,
  context: ExtensionContext,
) => AgentResourcesDiscoverResult | undefined;
type SessionStartHandler = (
  event: SessionStartEvent,
  context: ExtensionContext,
) => Promise<void>;
type BeforeAgentStartHandler = (
  event: BeforeAgentStartEvent,
  context: ExtensionContext,
) => BeforeAgentStartEventResult | undefined;

interface AgentResourcesDiscoverEvent {
  cwd: string;
  reason: "startup" | "reload";
  type: "resources_discover";
}

interface AgentResourcesDiscoverResult {
  skillPaths: string[];
}

interface RegisteredFlag {
  name: string;
  options: FlagOptions;
}

interface ModelIdentifier {
  id: string;
  provider: string;
}

interface HarnessOptions {
  availableModels?: ModelIdentifier[];
  availableToolNames?: string[];
  modelCanBeActivated?: boolean;
}

interface ExtensionHarness {
  activeToolSelections: string[][];
  beforeAgentStart: BeforeAgentStartHandler;
  context: ExtensionContext;
  modelSelections: ModelIdentifier[];
  registeredFlags: RegisteredFlag[];
  resourcesDiscover: ResourcesDiscoverHandler;
  sessionStart: SessionStartHandler;
  settingChanges: string[];
  thinkingLevelSelections: PiThinkingLevel[];
}

interface UnsetFlagCase {
  name: string;
  value: boolean | string | undefined;
}

const reinitializationReasons: Array<SessionStartEvent["reason"]> = [
  "reload",
  "new",
  "resume",
  "fork",
];
const unsetFlagCases: UnsetFlagCase[] = [
  { name: "an absent flag", value: undefined },
  { name: "a boolean flag", value: false },
  { name: "an empty agent name", value: "" },
];

let cwd: string;

function getRegisteredHandler(
  handlers: Map<string, unknown>,
  name: string,
): unknown {
  const handler: unknown = handlers.get(name);

  if (typeof handler !== "function") {
    throw new Error(`Handler not registered: ${name}`);
  }

  return handler;
}

function createHarness(
  flagValue: boolean | string | undefined,
  options: HarnessOptions = {},
): ExtensionHarness {
  const activeToolSelections: string[][] = [];
  const availableModels: PiModel[] = (options.availableModels ?? []).map(
    (model: ModelIdentifier): PiModel => model as PiModel,
  );
  const handlers: Map<string, unknown> = new Map();
  const modelSelections: ModelIdentifier[] = [];
  const registeredFlags: RegisteredFlag[] = [];
  const settingChanges: string[] = [];
  const thinkingLevelSelections: PiThinkingLevel[] = [];
  const context: ExtensionContext = {
    cwd,
    modelRegistry: {
      find(provider: string, modelId: string): PiModel | undefined {
        return availableModels.find(
          (model: PiModel): boolean =>
            model.provider === provider && model.id === modelId,
        );
      },
    } as ExtensionContext["modelRegistry"],
  } as ExtensionContext;
  const api: ExtensionAPI = {
    getAllTools(): ToolInfo[] {
      return (options.availableToolNames ?? []).map(
        (name: string): ToolInfo => ({ name }) as ToolInfo,
      );
    },
    getFlag(name: string): boolean | string | undefined {
      if (name !== "agent") {
        throw new Error(`Unexpected flag lookup: ${name}`);
      }

      return flagValue;
    },
    on(name: string, handler: unknown): void {
      handlers.set(name, handler);
    },
    registerFlag(name: string, flagOptions: FlagOptions): void {
      registeredFlags.push({ name, options: flagOptions });
    },
    setActiveTools(toolNames: string[]): void {
      activeToolSelections.push([...toolNames]);
      settingChanges.push(`tools:${toolNames.join(",")}`);
    },
    setModel(model: PiModel): Promise<boolean> {
      modelSelections.push({ id: model.id, provider: model.provider });
      settingChanges.push(`model:${model.provider}/${model.id}`);
      return Promise.resolve(options.modelCanBeActivated ?? true);
    },
    setThinkingLevel(thinkingLevel: PiThinkingLevel): void {
      thinkingLevelSelections.push(thinkingLevel);
      settingChanges.push(`thinkingLevel:${thinkingLevel}`);
    },
  } as unknown as ExtensionAPI;

  customAgentsExtension(api);

  return {
    activeToolSelections,
    beforeAgentStart: getRegisteredHandler(
      handlers,
      "before_agent_start",
    ) as BeforeAgentStartHandler,
    context,
    modelSelections,
    registeredFlags,
    resourcesDiscover: getRegisteredHandler(
      handlers,
      "resources_discover",
    ) as ResourcesDiscoverHandler,
    sessionStart: getRegisteredHandler(
      handlers,
      "session_start",
    ) as SessionStartHandler,
    settingChanges,
    thinkingLevelSelections,
  };
}

async function startExtension(
  harness: ExtensionHarness,
  reason: SessionStartEvent["reason"] = "startup",
): Promise<void> {
  const event: SessionStartEvent = { reason, type: "session_start" };
  await harness.sessionStart(event, harness.context);
}

function discoverResources(
  harness: ExtensionHarness,
  reason: AgentResourcesDiscoverEvent["reason"] = "startup",
): AgentResourcesDiscoverResult | undefined {
  const event: AgentResourcesDiscoverEvent = {
    cwd,
    reason,
    type: "resources_discover",
  };

  return harness.resourcesDiscover(event, harness.context);
}

function buildSystemPrompt(
  harness: ExtensionHarness,
  systemPrompt: string = "Base prompt",
): BeforeAgentStartEventResult | undefined {
  const event: BeforeAgentStartEvent = {
    prompt: "User prompt",
    systemPrompt,
    systemPromptOptions: { cwd },
    type: "before_agent_start",
  };

  return harness.beforeAgentStart(event, harness.context);
}

function writeAgentSpec(name: string, spec: AgentSpec): void {
  const agentsDirectory: string = join(cwd, ".pi", "custom-agents");
  mkdirSync(agentsDirectory, { recursive: true });
  writeFileSync(
    join(agentsDirectory, `${name}.json`),
    JSON.stringify(spec),
  );
}

function writeSkill(path: string): string {
  const absolutePath: string = join(cwd, path);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(
    absolutePath,
    "---\nname: test\ndescription: Test skill\n---\n",
  );
  return absolutePath;
}

beforeEach((): void => {
  cwd = mkdtempSync(join(tmpdir(), "pi-custom-agents-extension-"));
  vi.stubEnv("HOME", join(cwd, "home"));
  vi.stubEnv("XDG_CONFIG_HOME", join(cwd, "xdg"));
});

afterEach((): void => {
  vi.unstubAllEnvs();
  rmSync(cwd, { force: true, recursive: true });
});

describe("customAgentsExtension", (): void => {
  it("registers the string agent flag", (): void => {
    const harness: ExtensionHarness = createHarness(undefined);

    expect(harness.registeredFlags).toEqual([
      {
        name: "agent",
        options: {
          description: "Agent to start pi with",
          type: "string",
        },
      },
    ]);
  });

  for (const reason of reinitializationReasons) {
    it(`reinitializes during ${reason}`, async (): Promise<void> => {
      writeAgentSpec("reviewer", { prompt: "Review carefully" });
      const harness: ExtensionHarness = createHarness("reviewer");

      await startExtension(harness, reason);

      expect(buildSystemPrompt(harness)).toEqual({
        systemPrompt:
          "Base prompt\n\n# Agent Instructions\n\nReview carefully",
      });
    });
  }

  for (const flagCase of unsetFlagCases) {
    it(
      `does not initialize for ${flagCase.name}`,
      async (): Promise<void> => {
        const harness: ExtensionHarness = createHarness(flagCase.value);

        await startExtension(harness);

        expect(buildSystemPrompt(harness)).toBeUndefined();
      },
    );
  }

  it(
    "appends the selected agent prompt without changing settings",
    async (): Promise<void> => {
      writeAgentSpec("reviewer", { prompt: "Review carefully" });
      const harness: ExtensionHarness = createHarness("reviewer");

      await startExtension(harness);

      expect(buildSystemPrompt(harness)).toEqual({
        systemPrompt:
          "Base prompt\n\n# Agent Instructions\n\nReview carefully",
      });
      expect(harness.settingChanges).toEqual([]);
      expect(discoverResources(harness)).toBeUndefined();
    },
  );

  it("reapplies skill files during reload", async (): Promise<void> => {
    const relativeSkillPath: string = "skills/review/SKILL.md";
    const relativeSkill: string = writeSkill(relativeSkillPath);
    const absoluteSkill: string = writeSkill("shared/security/SKILL.md");
    writeAgentSpec("reviewer", {
      prompt: "Review carefully",
      skills: [relativeSkillPath, absoluteSkill],
    });
    const harness: ExtensionHarness = createHarness("reviewer");

    await startExtension(harness, "reload");

    expect(discoverResources(harness)).toEqual({
      skillPaths: [relativeSkill, absoluteSkill],
    });
    expect(discoverResources(harness, "reload")).toEqual({
      skillPaths: [relativeSkill, absoluteSkill],
    });
  });

  it("adds no skills for an empty selection", async (): Promise<void> => {
    writeAgentSpec("reviewer", {
      prompt: "Review carefully",
      skills: [],
    });
    const harness: ExtensionHarness = createHarness("reviewer");

    await startExtension(harness);

    expect(discoverResources(harness)).toBeUndefined();
  });

  it("reports invalid skill paths before changing settings", async (): Promise<void> => {
    writeAgentSpec("reviewer", {
      model: { id: "model", provider: "provider" },
      prompt: "Review carefully",
      skills: ["skills/missing"],
      thinkingLevel: "high",
      tools: ["read"],
    });
    const harness: ExtensionHarness = createHarness("reviewer", {
      availableModels: [{ id: "model", provider: "provider" }],
      availableToolNames: ["read"],
    });

    await expect(startExtension(harness)).rejects.toThrow(
      "No skill file found at location: skills/missing",
    );
    expect(harness.settingChanges).toEqual([]);
    expect(discoverResources(harness)).toBeUndefined();
  });

  it("rejects skill directory paths", async (): Promise<void> => {
    mkdirSync(join(cwd, "skills/review"), { recursive: true });
    writeAgentSpec("reviewer", {
      prompt: "Review carefully",
      skills: ["skills/review"],
    });
    const harness: ExtensionHarness = createHarness("reviewer");

    await expect(startExtension(harness)).rejects.toThrow(
      "No skill file found at location: skills/review",
    );
  });

  it("activates the selected tools", async (): Promise<void> => {
    writeAgentSpec("reviewer", {
      prompt: "Review carefully",
      tools: ["read", "grep"],
    });
    const harness: ExtensionHarness = createHarness("reviewer", {
      availableToolNames: ["write", "grep", "read"],
    });

    await startExtension(harness);

    expect(harness.activeToolSelections).toEqual([["read", "grep"]]);
    expect(buildSystemPrompt(harness)).toEqual({
      systemPrompt:
        "Base prompt\n\n# Agent Instructions\n\nReview carefully",
    });
  });

  it("disables all tools for an empty selection", async (): Promise<void> => {
    writeAgentSpec("advisor", {
      prompt: "Answer from memory",
      tools: [],
    });
    const harness: ExtensionHarness = createHarness("advisor", {
      availableToolNames: ["read"],
    });

    await startExtension(harness);

    expect(harness.activeToolSelections).toEqual([[]]);
  });

  it(
    "reapplies the model before tools and thinking level during reload",
    async (): Promise<void> => {
      writeAgentSpec("reviewer", {
        model: {
          id: "anthropic/claude-sonnet-4",
          provider: "openrouter",
        },
        prompt: "Review carefully",
        thinkingLevel: "xhigh",
        tools: ["read"],
      });
      const harness: ExtensionHarness = createHarness("reviewer", {
        availableModels: [
          { id: "other-model", provider: "other-provider" },
          { id: "anthropic/claude-sonnet-4", provider: "openrouter" },
        ],
        availableToolNames: ["read"],
      });

      await startExtension(harness, "reload");

      expect(harness.modelSelections).toEqual([
        { id: "anthropic/claude-sonnet-4", provider: "openrouter" },
      ]);
      expect(harness.thinkingLevelSelections).toEqual(["xhigh"]);
      expect(harness.settingChanges).toEqual([
        "model:openrouter/anthropic/claude-sonnet-4",
        "tools:read",
        "thinkingLevel:xhigh",
      ]);
    },
  );

  it(
    "applies a thinking level without changing the model",
    async (): Promise<void> => {
      writeAgentSpec("thinker", {
        prompt: "Think carefully",
        thinkingLevel: "max",
      });
      const harness: ExtensionHarness = createHarness("thinker");

      await startExtension(harness);

      expect(harness.modelSelections).toEqual([]);
      expect(harness.thinkingLevelSelections).toEqual(["max"]);
    },
  );

  it(
    "reports unavailable tools and all available tools",
    async (): Promise<void> => {
      writeAgentSpec("reviewer", {
        prompt: "Review carefully",
        tools: ["read", "missing", "other"],
      });
      const harness: ExtensionHarness = createHarness("reviewer", {
        availableToolNames: ["write", "read"],
      });

      await expect(startExtension(harness)).rejects.toThrow(
        'Agent "reviewer" requested unavailable tools: missing, other. Available tools: read, write',
      );
      expect(harness.activeToolSelections).toEqual([]);
      expect(buildSystemPrompt(harness)).toBeUndefined();
    },
  );

  it("reports when no tools are available", async (): Promise<void> => {
    writeAgentSpec("reviewer", {
      prompt: "Review carefully",
      tools: ["missing"],
    });
    const harness: ExtensionHarness = createHarness("reviewer");

    await expect(startExtension(harness)).rejects.toThrow(
      'Agent "reviewer" requested unavailable tools: missing. Available tools: (none)',
    );
  });

  it("reports an unknown model without listing models", async (): Promise<void> => {
    writeAgentSpec("reviewer", {
      model: { id: "model", provider: "missing" },
      prompt: "Review carefully",
    });
    const harness: ExtensionHarness = createHarness("reviewer", {
      availableModels: [{ id: "other-model", provider: "other-provider" }],
    });

    await expect(startExtension(harness)).rejects.toThrow(
      /^Unknown model "missing\/model" for agent "reviewer"$/,
    );
    expect(harness.settingChanges).toEqual([]);
  });

  it(
    "reports when model authentication is unavailable before changing other settings",
    async (): Promise<void> => {
      writeAgentSpec("reviewer", {
        model: { id: "claude-sonnet-4", provider: "anthropic" },
        prompt: "Review carefully",
        thinkingLevel: "high",
        tools: ["read"],
      });
      const harness: ExtensionHarness = createHarness("reviewer", {
        availableModels: [
          { id: "claude-sonnet-4", provider: "anthropic" },
        ],
        availableToolNames: ["read"],
        modelCanBeActivated: false,
      });

      await expect(startExtension(harness)).rejects.toThrow(
        'Model "anthropic/claude-sonnet-4" for agent "reviewer" is unavailable because authentication is not configured',
      );
      expect(harness.modelSelections).toEqual([
        { id: "claude-sonnet-4", provider: "anthropic" },
      ]);
      expect(harness.activeToolSelections).toEqual([]);
      expect(harness.thinkingLevelSelections).toEqual([]);
      expect(buildSystemPrompt(harness)).toBeUndefined();
    },
  );

  it(
    "reports no available agents for an empty directory",
    async (): Promise<void> => {
      const harness: ExtensionHarness = createHarness("missing");

      await expect(startExtension(harness)).rejects.toThrow(
        'Unknown agent "missing". Available agents: (none)',
      );
    },
  );

  it(
    "reports all available agents for an unknown name",
    async (): Promise<void> => {
      writeAgentSpec("reviewer", { prompt: "Review carefully" });
      writeAgentSpec("builder", { prompt: "Build carefully" });
      const harness: ExtensionHarness = createHarness("missing");

      await expect(startExtension(harness)).rejects.toThrow(
        'Unknown agent "missing". Available agents: builder, reviewer',
      );
    },
  );

  it("propagates invalid agent spec errors", async (): Promise<void> => {
    writeAgentSpec("invalid", { prompt: "" });
    const harness: ExtensionHarness = createHarness("invalid");

    await expect(startExtension(harness)).rejects.toThrow(
      'Invalid agent spec "invalid"',
    );
  });
});
