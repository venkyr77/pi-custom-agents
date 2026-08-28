import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AgentSpec } from "./agent-spec.js";
import { parseAgentSpecs } from "./spec-parser.js";

let cwd: string;

function createAgentsDirectory(): string {
  const agentsDirectory: string = join(cwd, "agents");
  mkdirSync(agentsDirectory, { recursive: true });
  return agentsDirectory;
}

function writeAgentSpec(name: string, value: Record<string, unknown>): void {
  const agentsDirectory: string = createAgentsDirectory();
  writeFileSync(join(agentsDirectory, `${name}.json`), JSON.stringify(value));
}

function captureError(action: () => unknown): Error {
  try {
    action();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }

    throw error;
  }

  throw new Error("Expected action to throw");
}

beforeEach((): void => {
  cwd = mkdtempSync(join(tmpdir(), "pi-custom-agents-parser-"));
});

afterEach((): void => {
  rmSync(cwd, { force: true, recursive: true });
});

describe("parseAgentSpecs", (): void => {
  it("returns an empty map when the agents directory is absent", (): void => {
    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd);

    expect(specs.size).toBe(0);
  });

  it("parses JSON specs in deterministic filename order", (): void => {
    writeAgentSpec("reviewer", { prompt: "Review carefully" });
    writeAgentSpec("builder", {
      model: { id: "claude-sonnet-4", provider: "anthropic" },
      prompt: "Build carefully",
      skills: ["skills/build"],
      thinkingLevel: "high",
      tools: ["read", "write"],
    });
    writeAgentSpec("code.audit", { prompt: "Audit carefully" });

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd);

    expect([...specs.entries()]).toEqual([
      [
        "builder",
        {
          model: { id: "claude-sonnet-4", provider: "anthropic" },
          prompt: "Build carefully",
          skills: ["skills/build"],
          thinkingLevel: "high",
          tools: ["read", "write"],
        },
      ],
      ["code.audit", { prompt: "Audit carefully" }],
      ["reviewer", { prompt: "Review carefully" }],
    ]);
  });

  it("ignores unsupported files, directories, and symbolic links", (): void => {
    const agentsDirectory: string = createAgentsDirectory();
    const linkedSpec: string = join(cwd, "linked.json");
    writeFileSync(join(agentsDirectory, "README.md"), "ignored");
    writeFileSync(
      join(agentsDirectory, "uppercase.JSON"),
      JSON.stringify({ prompt: "ignored" }),
    );
    mkdirSync(join(agentsDirectory, "nested"));
    writeFileSync(linkedSpec, JSON.stringify({ prompt: "ignored" }));
    symlinkSync(linkedSpec, join(agentsDirectory, "linked.json"));

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd);

    expect(specs.size).toBe(0);
  });

  it("reports malformed JSON with the agent name, path, and cause", (): void => {
    const agentsDirectory: string = createAgentsDirectory();
    const path: string = join(agentsDirectory, "broken.json");
    writeFileSync(path, "{");

    const error: Error = captureError((): Map<string, AgentSpec> =>
      parseAgentSpecs(cwd),
    );

    expect(error.message).toContain('Could not parse agent spec "broken"');
    expect(error.message).toContain(path);
    expect(error.cause).toBeInstanceOf(SyntaxError);
  });

  it("reports schema violations with the agent name and path", (): void => {
    writeAgentSpec("invalid", { prompt: "", unexpected: true });
    const path: string = join(cwd, "agents", "invalid.json");

    const error: Error = captureError((): Map<string, AgentSpec> =>
      parseAgentSpecs(cwd),
    );

    expect(error.message).toContain('Invalid agent spec "invalid"');
    expect(error.message).toContain(path);
    expect(error.message).toContain("too_small");
    expect(error.message).toContain("unrecognized_keys");
  });
});
