import { describe, expect, it } from "vitest";

import {
  agentSpecSchema,
  type AgentSpec,
  type AgentThinkingLevel,
} from "./agent-spec.js";

interface InvalidAgentSpecCase {
  name: string;
  value: unknown;
}

const invalidAgentSpecCases: InvalidAgentSpecCase[] = [
  { name: "a non-object value", value: null },
  { name: "a missing prompt", value: {} },
  { name: "a non-string prompt", value: { prompt: 1 } },
  { name: "an empty prompt", value: { prompt: "" } },
  { name: "a non-object model", value: { model: "model-id", prompt: "Valid" } },
  {
    name: "a model without a provider",
    value: { model: { id: "model-id" }, prompt: "Valid" },
  },
  {
    name: "a model with an empty provider",
    value: { model: { id: "model-id", provider: "" }, prompt: "Valid" },
  },
  {
    name: "a model with a non-string provider",
    value: { model: { id: "model-id", provider: 1 }, prompt: "Valid" },
  },
  {
    name: "a model without an identifier",
    value: { model: { provider: "provider" }, prompt: "Valid" },
  },
  {
    name: "a model with an empty identifier",
    value: { model: { id: "", provider: "provider" }, prompt: "Valid" },
  },
  {
    name: "a model with a non-string identifier",
    value: { model: { id: 1, provider: "provider" }, prompt: "Valid" },
  },
  {
    name: "a model with an unknown field",
    value: {
      model: { id: "model-id", provider: "provider", unknown: true },
      prompt: "Valid",
    },
  },
  {
    name: "a non-string thinking level",
    value: { prompt: "Valid", thinkingLevel: 1 },
  },
  {
    name: "an unsupported thinking level",
    value: { prompt: "Valid", thinkingLevel: "extreme" },
  },
  {
    name: "a non-array skills value",
    value: { prompt: "Valid", skills: "skills/review" },
  },
  {
    name: "a non-string skill path",
    value: { prompt: "Valid", skills: ["skills/review", 1] },
  },
  { name: "an empty skill path", value: { prompt: "Valid", skills: [""] } },
  {
    name: "duplicate skill paths",
    value: { prompt: "Valid", skills: ["skills/review", "skills/review"] },
  },
  { name: "a non-array tools value", value: { prompt: "Valid", tools: "read" } },
  {
    name: "a non-string tool name",
    value: { prompt: "Valid", tools: ["read", 1] },
  },
  { name: "an empty tool name", value: { prompt: "Valid", tools: [""] } },
  {
    name: "duplicate tool names",
    value: { prompt: "Valid", tools: ["read", "read"] },
  },
  { name: "an unknown field", value: { prompt: "Valid", unknown: true } },
];

const validThinkingLevels: AgentThinkingLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

describe("agentSpecSchema", (): void => {
  it("parses a valid agent spec without a tool selection", (): void => {
    const expected: AgentSpec = { prompt: "Review carefully" };
    const result: AgentSpec = agentSpecSchema.parse(expected);

    expect(result).toEqual(expected);
  });

  it("parses a valid agent spec with a model and selected tools", (): void => {
    const expected: AgentSpec = {
      model: {
        id: "anthropic/claude-sonnet-4",
        provider: "openrouter",
      },
      prompt: "Review carefully",
      tools: ["read", "grep"],
    };
    const result: AgentSpec = agentSpecSchema.parse(expected);

    expect(result).toEqual(expected);
  });

  it("parses a valid agent spec with selected skills", (): void => {
    const expected: AgentSpec = {
      prompt: "Review carefully",
      skills: ["skills/review", "/shared/skills/security/SKILL.md"],
    };
    const result: AgentSpec = agentSpecSchema.parse(expected);

    expect(result).toEqual(expected);
  });

  it("parses a valid agent spec with no additional skills", (): void => {
    const expected: AgentSpec = { prompt: "Review carefully", skills: [] };
    const result: AgentSpec = agentSpecSchema.parse(expected);

    expect(result).toEqual(expected);
  });

  it("parses a valid agent spec with all tools disabled", (): void => {
    const expected: AgentSpec = { prompt: "Answer from memory", tools: [] };
    const result: AgentSpec = agentSpecSchema.parse(expected);

    expect(result).toEqual(expected);
  });

  for (const thinkingLevel of validThinkingLevels) {
    it(`parses the ${thinkingLevel} thinking level`, (): void => {
      const expected: AgentSpec = {
        prompt: "Think carefully",
        thinkingLevel,
      };
      const result: AgentSpec = agentSpecSchema.parse(expected);

      expect(result).toEqual(expected);
    });
  }

  for (const invalidCase of invalidAgentSpecCases) {
    it(`rejects ${invalidCase.name}`, (): void => {
      expect(agentSpecSchema.safeParse(invalidCase.value).success).toBe(false);
    });
  }
});
