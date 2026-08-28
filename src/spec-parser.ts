import {
  type Dirent,
  existsSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { basename, extname, join } from "node:path";
import type { ZodSafeParseResult } from "zod";

import { agentSpecSchema, type AgentSpec } from "./agent-spec.js";

const AGENT_SPEC_EXTENSION: string = ".json";

export function parseAgentSpecs(cwd: string): Map<string, AgentSpec> {
  const agentsDirectory: string = join(cwd, "agents");

  if (!existsSync(agentsDirectory)) {
    return new Map();
  }

  const entries: Dirent[] = readdirSync(agentsDirectory, {
    withFileTypes: true,
  })
    .filter(
      (entry: Dirent) =>
        entry.isFile() && extname(entry.name) === AGENT_SPEC_EXTENSION,
    )
    .sort((left: Dirent, right: Dirent) =>
      left.name.localeCompare(right.name),
    );

  const specs: Map<string, AgentSpec> = new Map();

  for (const entry of entries) {
    const name: string = basename(entry.name, AGENT_SPEC_EXTENSION);
    const path: string = join(agentsDirectory, entry.name);

    let input: unknown;

    try {
      input = JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      const message: string = String(error);
      throw new Error(
        `Could not parse agent spec "${name}" at ${path}: ${message}`,
        { cause: error },
      );
    }

    const result: ZodSafeParseResult<AgentSpec> =
      agentSpecSchema.safeParse(input);

    if (!result.success) {
      throw new Error(
        `Invalid agent spec "${name}" at ${path}: ${result.error.message}`,
      );
    }

    specs.set(name, result.data);
  }

  return specs;
}
