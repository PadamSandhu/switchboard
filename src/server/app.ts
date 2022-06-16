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
    const revision = store.getProjectRevision();
    return {
      status: "ok",
      revision,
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

  app.put<{ Params: { key: string; env: string } }>(
    "/api/v1/flags/:key/environments/:env",
    async (request, reply) => {
      try {
        const environment = parseEnvironment(request.params.env);
        const body = updateFlagEnvironmentSchema.parse(request.body);
        if (body.rolloutBps < 0 || body.rolloutBps > 10000) {
          return reply.code(400).send({ error: "rolloutBps must be between 0 and 10000" });
        }
        const actor = extractActor(request);
        const { flag, revision } = store.updateFlagEnvironment(
          request.params.key,
          environment,
          body,
          actor
        );
        sseHub.publish({
          type: "flag.updated",
          environment,
          flagKey: flag.key,
          revision,
          payload: flag
        });
        return reply.code(200).send({ flag, revision });
      } catch (err) {
        if (err instanceof NotFoundError) {
          return reply.code(404).send({ error: err.message });
        }
        if (err instanceof VersionConflictError) {
          return reply.code(409).send({
            error: err.message,
            expectedVersion: err.expectedVersion,
            actualVersion: err.actualVersion
          });
        }
        return reply.code(400).send({ error: (err as Error).message });
      }
    }
  );

  app.get<{ Querystring: { environment?: string } }>(
    "/api/v1/experiments",
    async (request, reply) => {
      try {
        const environment = request.query.environment
          ? parseEnvironment(request.query.environment)
          : undefined;
        return { experiments: store.listExperiments(environment) };
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }
    }
  );

  app.post("/api/v1/experiments", async (request, reply) => {
    try {
      const body = createExperimentSchema.parse(request.body);
      const actor = extractActor(request);
      const { experiment, revision } = store.createExperiment(body, actor);
      const updatedFlag = store.getFlag(experiment.flagKey);
      sseHub.publish({
        type: "experiment.updated",
        environment: experiment.environment,
        flagKey: experiment.flagKey,
        revision,
        payload: { experiment, flag: updatedFlag }
      });
      return reply.code(201).send({ experiment, revision });
    } catch (err) {
      if (err instanceof NotFoundError) {
        return reply.code(404).send({ error: err.message });
      }
      if (err instanceof ConflictError) {
        return reply.code(409).send({ error: err.message });
      }
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post("/api/v1/evaluate", async (request, reply) => {
    try {
      const body = evaluateRequestSchema.parse(request.body);
      const requestedEnv: EnvironmentName = body.environment || "production";
      const authCheck = resolveAuthorizedEnvironment(request, store, requestedEnv);
      if (!authCheck.ok) {
        return reply.code(401).send({ error: authCheck.message });
      }
      const snapshot = store.buildRulesetSnapshot(authCheck.environment);

      if (body.flagKey) {
        const result = evaluateSnapshot(snapshot, body.flagKey, body.context);
        return {
          environment: authCheck.environment,
          revision: snapshot.revision,
          result
        };
      }

      const keys =
        body.flagKeys && body.flagKeys.length > 0
          ? body.flagKeys
          : Object.keys(snapshot.flags);
      const results: Record<string, EvaluationResult> = {};
      for (const key of keys) {
        results[key] = evaluateSnapshot(snapshot, key, body.context);
      }
      return {
        environment: authCheck.environment,
        revision: snapshot.revision,
        results
      };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get<{ Querystring: { environment?: string } }>(
    "/api/v1/ruleset",
    async (request, reply) => {
      try {
        const requestedEnv = parseEnvironment(request.query.environment);
        const authCheck = resolveAuthorizedEnvironment(request, store, requestedEnv);
        if (!authCheck.ok) {
          return reply.code(401).send({ error: authCheck.message });
        }

        const snapshot = store.buildRulesetSnapshot(authCheck.environment);
        const ifNoneMatch = request.headers["if-none-match"];
        if (ifNoneMatch === snapshot.etag) {
          return reply.code(304).header("ETag", snapshot.etag).send();
        }

        return reply
          .code(200)
          .header("ETag", snapshot.etag)
          .header("Cache-Control", "private, max-age=0, must-revalidate")
          .send(snapshot);
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }
    }
  );

  app.get<{ Querystring: { environment?: string; lastEventId?: string } }>(
    "/api/v1/stream",
    async (request, reply) => {
      let environment: EnvironmentName | undefined;
      if (request.query.environment) {
        try {
          environment = parseEnvironment(request.query.environment);
        } catch (err) {
          return reply.code(400).send({ error: (err as Error).message });
        }
      }

      const rawLastId =
        request.headers["last-event-id"] || request.query.lastEventId;
      const lastEventId =
        typeof rawLastId === "string" && rawLastId.trim().length > 0
          ? Number(rawLastId)
          : undefined;

      reply.hijack();
      const unsubscribe = sseHub.subscribe(reply.raw, environment, lastEventId);
      request.raw.on("close", () => {
        unsubscribe();
      });
    }
  );

  app.get<{ Querystring: { resourceKey?: string; actor?: string; limit?: string } }>(
    "/api/v1/audit",
    async (request) => {
      const limit = request.query.limit ? Number(request.query.limit) : 50;
      const events = store.listAuditEvents({
        resourceKey: request.query.resourceKey,
        actor: request.query.actor,
        limit: Number.isFinite(limit) ? limit : 50
      });
      return { events };
    }
  );

  app.get("/api/v1/keys", async () => {
    return { keys: store.listApiKeys() };
  });

  app.post("/api/v1/keys", async (request, reply) => {
    try {
      const body = createApiKeySchema.parse(request.body);
      const actor = extractActor(request);
      const created = store.createApiKey(body.label, body.environment, actor);
      return reply.code(201).send(created);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  return { app, sseHub };
}
