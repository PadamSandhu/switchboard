import Fastify, { FastifyInstance } from "fastify";
import { evaluateSnapshot } from "../sdk/evaluator";
import { ENVIRONMENTS, EnvironmentName, EvaluationResult } from "../shared/types";
import { extractActor, resolveAuthorizedEnvironment } from "./auth";
import { SseStreamHub } from "./sse";
import {
  ConflictError,
  NotFoundError,
  SwitchboardStore,
  VersionConflictError
} from "./store";
import {
  createApiKeySchema,
  createExperimentSchema,
  createFlagSchema,
  evaluateRequestSchema,
  parseEnvironment,
  updateFlagEnvironmentSchema
} from "./validation";

export interface BuildAppOptions {
  store: SwitchboardStore;
  logger?: boolean;
}

export function buildApp(options: BuildAppOptions): {
  app: FastifyInstance;
  sseHub: SseStreamHub;
} {
  const { store, logger = false } = options;
  const app = Fastify({ logger });
  const sseHub = new SseStreamHub();

  app.addHook("onClose", (_instance, done) => {
    sseHub.closeAll();
    done();
  });

  app.get("/api/health", async () => {
    return {
      status: "ok",
      revision: store.getProjectRevision(),
      flagsCount: store.listFlags().length
    };
  });

  app.get("/api/v1/flags", async () => {
    return { flags: store.listFlags() };
  });

  app.get<{ Params: { key: string } }>("/api/v1/flags/:key", async (request, reply) => {
    const flag = store.getFlag(request.params.key);
    if (!flag) {
      return reply.code(404).send({ error: `Flag '${request.params.key}' not found` });
    }
    return { flag };
  });

  app.post("/api/v1/flags", async (request, reply) => {
    try {
      const body = createFlagSchema.parse(request.body);
      if (body.key.trim().length < 2 || !/^[a-z0-9][a-z0-9._-]*$/.test(body.key)) {
        return reply.code(400).send({ error: "Invalid flag key format" });
      }
      const actor = extractActor(request);
      const { flag, revision } = store.createFlag(
        {
          key: body.key.trim(),
          name: body.name.trim(),
          description: body.description ? body.description.trim() : "",
          valueType: body.valueType,
          variants: body.variants,
          defaultVariant: body.defaultVariant,
          offVariant: body.offVariant,
          rolloutBps: body.rolloutBps
        },
        actor
      );
      for (const env of ENVIRONMENTS) {
        sseHub.publish({
          type: "flag.created",
          environment: env,
          flagKey: flag.key,
          revision,
          payload: flag
        });
      }
      return reply.code(201).send({ flag, revision });
    } catch (err) {
      if (err instanceof ConflictError) {
        return reply.code(409).send({ error: err.message });
      }
      return reply.code(400).send({ error: (err as Error).message });
    }
  });


  return { app, sseHub };
}
