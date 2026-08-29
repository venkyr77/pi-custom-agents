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
let environment: NodeJS.ProcessEnv;
let home: string;
let xdgConfigHome: string;

function getProjectAgentsDirectory(): string {
  return join(cwd, ".pi", "custom-agents");
}

function getUserAgentsDirectory(): string {
  return join(xdgConfigHome, ".pi", "custom-agents");
}

function createAgentsDirectory(directory: string): string {
  mkdirSync(directory, { recursive: true });
  return directory;
}

function writeAgentSpec(
  name: string,
  value: Record<string, unknown>,
  directory: string = getProjectAgentsDirectory(),
): void {
  createAgentsDirectory(directory);
  writeFileSync(join(directory, `${name}.json`), JSON.stringify(value));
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
  home = join(cwd, "home");
  xdgConfigHome = join(cwd, "xdg");
  environment = { HOME: home };
  environment.XDG_CONFIG_HOME = xdgConfigHome;
});

afterEach((): void => {
  rmSync(cwd, { force: true, recursive: true });
});

describe("parseAgentSpecs", (): void => {
  it("returns an empty map when both agent directories are absent", (): void => {
    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

    expect(specs.size).toBe(0);
  });

  it("parses project specs in deterministic filename order", (): void => {
    writeAgentSpec("reviewer", { prompt: "Review carefully" });
    writeAgentSpec("builder", {
      model: { id: "claude-sonnet-4", provider: "anthropic" },
      prompt: "Build carefully",
      skills: ["skills/build"],
      thinkingLevel: "high",
      tools: ["read", "write"],
    });
    writeAgentSpec("code.audit", { prompt: "Audit carefully" });

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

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

  it("merges user and project specs with project precedence", (): void => {
    const userAgentsDirectory: string = getUserAgentsDirectory();
    writeAgentSpec(
      "architect",
      { prompt: "Design globally" },
      userAgentsDirectory,
    );
    createAgentsDirectory(userAgentsDirectory);
    writeFileSync(join(userAgentsDirectory, "reviewer.json"), "{");
    writeAgentSpec("builder", { prompt: "Build locally" });
    writeAgentSpec("reviewer", { prompt: "Review locally" });

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

    expect([...specs.entries()]).toEqual([
      ["architect", { prompt: "Design globally" }],
      ["builder", { prompt: "Build locally" }],
      ["reviewer", { prompt: "Review locally" }],
    ]);
  });

  it("uses the HOME configuration fallback", (): void => {
    const fallbackDirectory: string = join(
      home,
      ".config",
      ".pi",
      "custom-agents",
    );
    environment = { HOME: home };
    writeAgentSpec(
      "reviewer",
      { prompt: "Review globally" },
      fallbackDirectory,
    );

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

    expect([...specs.entries()]).toEqual([
      ["reviewer", { prompt: "Review globally" }],
    ]);
  });

  it("supports project specs when no user configuration root exists", (): void => {
    environment = {};
    writeAgentSpec("reviewer", { prompt: "Review locally" });

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

    expect([...specs.entries()]).toEqual([
      ["reviewer", { prompt: "Review locally" }],
    ]);
  });

  it("ignores unsupported files, directories, and symbolic links", (): void => {
    const agentsDirectory: string = createAgentsDirectory(
      getProjectAgentsDirectory(),
    );
    const linkedSpec: string = join(cwd, "linked.json");
    writeFileSync(join(agentsDirectory, "README.md"), "ignored");
    writeFileSync(
      join(agentsDirectory, "uppercase.JSON"),
      JSON.stringify({ prompt: "ignored" }),
    );
    mkdirSync(join(agentsDirectory, "nested"));
    writeFileSync(linkedSpec, JSON.stringify({ prompt: "ignored" }));
    symlinkSync(linkedSpec, join(agentsDirectory, "linked.json"));

    const specs: Map<string, AgentSpec> = parseAgentSpecs(cwd, environment);

    expect(specs.size).toBe(0);
  });

  it("reports malformed JSON with the agent name, path, and cause", (): void => {
    const agentsDirectory: string = createAgentsDirectory(
      getProjectAgentsDirectory(),
    );
    const path: string = join(agentsDirectory, "broken.json");
    writeFileSync(path, "{");

    const error: Error = captureError((): Map<string, AgentSpec> =>
      parseAgentSpecs(cwd, environment),
    );

    expect(error.message).toContain('Could not parse agent spec "broken"');
    expect(error.message).toContain(path);
    expect(error.cause).toBeInstanceOf(SyntaxError);
  });

  it("reports schema violations with the agent name and path", (): void => {
    writeAgentSpec("invalid", { prompt: "", unexpected: true });
    const path: string = join(
      getProjectAgentsDirectory(),
      "invalid.json",
    );

    const error: Error = captureError((): Map<string, AgentSpec> =>
      parseAgentSpecs(cwd, environment),
    );

    expect(error.message).toContain('Invalid agent spec "invalid"');
    expect(error.message).toContain(path);
    expect(error.message).toContain("too_small");
    expect(error.message).toContain("unrecognized_keys");
  });
});
