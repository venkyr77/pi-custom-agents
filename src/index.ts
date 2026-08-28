import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type {
  BeforeAgentStartEvent,
  BeforeAgentStartEventResult,
  ExtensionAPI,
  ExtensionContext,
  SessionStartEvent,
  ToolInfo,
} from "@earendil-works/pi-coding-agent";

import type { AgentSpec } from "./agent-spec.js";
import { parseAgentSpecs } from "./spec-parser.js";

type RegisteredModel = NonNullable<
  ReturnType<ExtensionContext["modelRegistry"]["find"]>
>;

interface AgentResourcesDiscoverEvent {
  cwd: string;
  reason: "startup" | "reload";
  type: "resources_discover";
}

interface AgentResourcesDiscoverResult {
  skillPaths: string[];
}

export default function customAgentsExtension(pi: ExtensionAPI): void {
  let agentSkillPaths: string[] = [];
  let agentSpec: AgentSpec | undefined;

  pi.registerFlag("agent", {
    description: "Agent to start pi with",
    type: "string",
  });

  pi.on(
    "session_start",
    async (
      event: SessionStartEvent,
      ctx: ExtensionContext,
    ): Promise<void> => {
      if (event.reason !== "startup") {
        return;
      }

      const requestedAgent: boolean | string | undefined = pi.getFlag("agent");

      if (typeof requestedAgent !== "string" || requestedAgent.length === 0) {
        return;
      }

      const specs: Map<string, AgentSpec> = parseAgentSpecs(ctx.cwd);
      const spec: AgentSpec | undefined = specs.get(requestedAgent);

      if (spec === undefined) {
        const availableAgents: string =
          [...specs.keys()].join(", ") || "(none)";

        throw new Error(
          `Unknown agent "${requestedAgent}". Available agents: ${availableAgents}`,
        );
      }

      const skillPaths: string[] = [];

      for (const skillPath of spec.skills ?? []) {
        const resolvedSkillPath: string = resolve(ctx.cwd, skillPath);

        if (
          !existsSync(resolvedSkillPath) ||
          !statSync(resolvedSkillPath).isFile()
        ) {
          throw new Error(
            `No skill file found at location: ${skillPath}`,
          );
        }

        skillPaths.push(resolvedSkillPath);
      }

      if (spec.tools !== undefined) {
        const availableToolNames: string[] = pi
          .getAllTools()
          .map((tool: ToolInfo): string => tool.name)
          .sort((left: string, right: string): number =>
            left.localeCompare(right),
          );
        const availableTools: Set<string> = new Set(availableToolNames);
        const unavailableTools: string[] = spec.tools.filter(
          (tool: string): boolean => !availableTools.has(tool),
        );

        if (unavailableTools.length > 0) {
          const availableToolList: string =
            availableToolNames.join(", ") || "(none)";

          throw new Error(
            `Agent "${requestedAgent}" requested unavailable tools: ${unavailableTools.join(", ")}. Available tools: ${availableToolList}`,
          );
        }
      }

      if (spec.model !== undefined) {
        const modelName: string = `${spec.model.provider}/${spec.model.id}`;
        const selectedModel: RegisteredModel | undefined =
          ctx.modelRegistry.find(spec.model.provider, spec.model.id);

        if (selectedModel === undefined) {
          throw new Error(
            `Unknown model "${modelName}" for agent "${requestedAgent}"`,
          );
        }

        const modelActivated: boolean = await pi.setModel(selectedModel);

        if (!modelActivated) {
          throw new Error(
            `Model "${modelName}" for agent "${requestedAgent}" is unavailable because authentication is not configured`,
          );
        }
      }

      if (spec.tools !== undefined) {
        pi.setActiveTools(spec.tools);
      }

      if (spec.thinkingLevel !== undefined) {
        pi.setThinkingLevel(spec.thinkingLevel);
      }

      agentSkillPaths = skillPaths;
      agentSpec = spec;
    },
  );

  pi.on(
    "resources_discover",
    (
      event: AgentResourcesDiscoverEvent,
    ): AgentResourcesDiscoverResult | undefined => {
      if (
        event.reason !== "startup" ||
        agentSkillPaths.length === 0
      ) {
        return undefined;
      }

      return { skillPaths: agentSkillPaths };
    },
  );

  pi.on(
    "before_agent_start",
    (
      event: BeforeAgentStartEvent,
    ): BeforeAgentStartEventResult | undefined => {
      if (agentSpec === undefined) {
        return undefined;
      }

      return {
        systemPrompt: `${event.systemPrompt}

# Agent Instructions

${agentSpec.prompt}`,
      };
    },
  );
}
