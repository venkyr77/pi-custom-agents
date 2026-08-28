import type {
  ExtensionAPI,
} from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerFlag("agent", {
    description: "Project agent to use",
    type: "string",
  });
}
