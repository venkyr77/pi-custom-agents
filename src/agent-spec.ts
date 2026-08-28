import { z } from "zod";

export interface AgentModel {
  id: string;
  provider: string;
}

export type AgentThinkingLevel =
  | "off"
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";

const agentModelSchema: z.ZodType<AgentModel> = z.strictObject({
  id: z.string().min(1, "Agent model identifier cannot be empty"),
  provider: z.string().min(1, "Agent model provider cannot be empty"),
});
const agentThinkingLevelSchema: z.ZodType<AgentThinkingLevel> = z.enum([
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]);
const agentSkillsSchema: z.ZodType<string[]> = z
  .array(z.string().min(1, "Skill path cannot be empty"))
  .refine(
    (skills: string[]): boolean => new Set(skills).size === skills.length,
    "Agent skills cannot contain duplicate paths",
  );
const agentToolsSchema: z.ZodType<string[]> = z
  .array(z.string().min(1, "Tool name cannot be empty"))
  .refine(
    (tools: string[]): boolean => new Set(tools).size === tools.length,
    "Agent tools cannot contain duplicates",
  );

export const agentSpecSchema: z.ZodType<{
  model?: AgentModel;
  prompt: string;
  skills?: string[];
  thinkingLevel?: AgentThinkingLevel;
  tools?: string[];
}> = z.strictObject({
  model: agentModelSchema.optional(),
  prompt: z.string().min(1, "Agent prompt cannot be empty"),
  skills: agentSkillsSchema.optional(),
  thinkingLevel: agentThinkingLevelSchema.optional(),
  tools: agentToolsSchema.optional(),
});

export type AgentSpec = z.infer<typeof agentSpecSchema>;
