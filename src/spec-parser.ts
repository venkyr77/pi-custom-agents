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
const AGENT_SPEC_DIRECTORY: string[] = [".pi", "custom-agents"];

interface AgentSpecFile {
  name: string;
  path: string;
}

function getUserAgentsDirectory(
  environment: NodeJS.ProcessEnv,
): string | undefined {
  const xdgConfigHome: string | undefined = environment.XDG_CONFIG_HOME;

  if (xdgConfigHome) {
    return join(xdgConfigHome, ...AGENT_SPEC_DIRECTORY);
  }

  const home: string | undefined = environment.HOME;

  if (home) {
    return join(home, ".config", ...AGENT_SPEC_DIRECTORY);
  }

  return undefined;
}

function findAgentSpecFiles(directory: string): AgentSpecFile[] {
  if (!existsSync(directory)) {
    return [];
  }

  return readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry: Dirent): boolean =>
        entry.isFile() && extname(entry.name) === AGENT_SPEC_EXTENSION,
    )
    .map(
      (entry: Dirent): AgentSpecFile => ({
        name: basename(entry.name, AGENT_SPEC_EXTENSION),
        path: join(directory, entry.name),
      }),
    );
}

function parseAgentSpec(file: AgentSpecFile): AgentSpec {
  let input: unknown;

  try {
    input = JSON.parse(readFileSync(file.path, "utf8"));
  } catch (error) {
    const message: string = String(error);
    throw new Error(
      `Could not parse agent spec "${file.name}" at ${file.path}: ${message}`,
      { cause: error },
    );
  }

  const result: ZodSafeParseResult<AgentSpec> =
    agentSpecSchema.safeParse(input);

  if (!result.success) {
    throw new Error(
      `Invalid agent spec "${file.name}" at ${file.path}: ${result.error.message}`,
    );
  }

  return result.data;
}

export function parseAgentSpecs(
  cwd: string,
  environment: NodeJS.ProcessEnv = process.env,
): Map<string, AgentSpec> {
  const projectAgentsDirectory: string = join(
    cwd,
    ...AGENT_SPEC_DIRECTORY,
  );
  const userAgentsDirectory: string | undefined =
    getUserAgentsDirectory(environment);
  const directories: string[] =
    userAgentsDirectory === undefined
      ? [projectAgentsDirectory]
      : [userAgentsDirectory, projectAgentsDirectory];
  const filesByName: Map<string, AgentSpecFile> = new Map();

  for (const directory of directories) {
    for (const file of findAgentSpecFiles(directory)) {
      filesByName.set(file.name, file);
    }
  }

  const files: AgentSpecFile[] = [...filesByName.values()].sort(
    (left: AgentSpecFile, right: AgentSpecFile): number =>
      left.name.localeCompare(right.name),
  );
  const specs: Map<string, AgentSpec> = new Map();

  for (const file of files) {
    specs.set(file.name, parseAgentSpec(file));
  }

  return specs;
}
