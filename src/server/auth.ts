import { FastifyRequest } from "fastify";
import { EnvironmentName } from "../shared/types";
import { SwitchboardStore } from "./store";

export function extractActor(request: FastifyRequest): string {
  const actorHeader = request.headers["x-actor"];
  if (typeof actorHeader === "string" && actorHeader.trim().length > 0) {
    return actorHeader.trim();
  }
  return "console-operator";
}

export function extractSdkKey(request: FastifyRequest): string | null {
  const direct = request.headers["x-sdk-key"];
  if (typeof direct === "string" && direct.trim().length > 0) {
    return direct.trim();
  }
  const auth = request.headers.authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token.startsWith("sb_")) {
      return token;
    }
  }
  return null;
}

export function resolveAuthorizedEnvironment(
  request: FastifyRequest,
  store: SwitchboardStore,
  requestedEnv: EnvironmentName
): { ok: true; environment: EnvironmentName } | { ok: false; message: string } {
  const sdkKey = extractSdkKey(request);
  if (!sdkKey) {
    return { ok: true, environment: requestedEnv };
  }
  const verified = store.verifyApiKey(sdkKey);
  if (!verified) {
    return { ok: false, message: "Invalid SDK API key" };
  }
  if (verified.environment !== requestedEnv) {
    return {
      ok: false,
      message: `SDK key is scoped to '${verified.environment}', not '${requestedEnv}'`
    };
  }
  return { ok: true, environment: verified.environment };
}
