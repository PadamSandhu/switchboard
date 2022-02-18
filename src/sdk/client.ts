import http from "http";
import https from "https";
import { URL } from "url";
import {
  EnvironmentName,
  EvaluationContext,
  EvaluationResult,
  FeatureFlag,
  RulesetDeltaEvent,
  RulesetSnapshot
} from "../shared/types";
import { evaluateSnapshot } from "./evaluator";

export interface SwitchboardClientOptions {
  baseUrl: string;
  sdkKey?: string;
  environment?: EnvironmentName;
  bootstrap?: RulesetSnapshot;
}

export class SwitchboardClient {
  private baseUrl: string;
  private sdkKey?: string;
  private environment: EnvironmentName;
  private snapshot: RulesetSnapshot | null;
  private lastEventId = 0;

  constructor(options: SwitchboardClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.sdkKey = options.sdkKey;
    this.environment = options.environment || "production";
    this.snapshot = options.bootstrap || null;
  }

  getSnapshot(): RulesetSnapshot | null {
    return this.snapshot;
  }

  async sync(): Promise<{ updated: boolean; snapshot: RulesetSnapshot }> {
    const endpoint = new URL(`${this.baseUrl}/api/v1/ruleset?environment=${this.environment}`);
    const headers: Record<string, string> = {};
    if (this.sdkKey) {
      headers["x-sdk-key"] = this.sdkKey;
    }
    if (this.snapshot?.etag) {
      headers["if-none-match"] = this.snapshot.etag;
    }

    const res = await this.requestJson(endpoint, headers);
    if (res.statusCode === 304 && this.snapshot) {
      return { updated: false, snapshot: this.snapshot };
    }
    if (res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
      throw new Error(`Ruleset sync failed with status ${res.statusCode}`);
    }
    const parsed = JSON.parse(res.body) as RulesetSnapshot;
    this.snapshot = parsed;
    return { updated: true, snapshot: parsed };
  }

  applyDelta(event: RulesetDeltaEvent): void {
    if (event.id > this.lastEventId) {
      this.lastEventId = event.id;
    }
    if (event.environment !== this.environment || !this.snapshot) {
      return;
    }
    if ((event.type === "flag.updated" || event.type === "flag.created") && event.payload) {
      const flag = event.payload as FeatureFlag;
      const envConfig = flag.environments[this.environment];
      if (envConfig) {
        this.snapshot.flags[flag.key] = {
          key: flag.key,
          valueType: flag.valueType,
          variants: flag.variants,
          config: envConfig
        };
        this.snapshot.revision = event.revision;
        this.snapshot.generatedAt = event.timestamp;
      }
    }
  }

  evaluate(flagKey: string, context: EvaluationContext): EvaluationResult {
    if (!this.snapshot) {
      return {
        flagKey,
        value: null,
        variant: "off",
        reason: "FLAG_NOT_FOUND",
        ruleId: null,
        bucket: 0
      };
    }
    return evaluateSnapshot(this.snapshot, flagKey, context);
  }

  evaluateAll(context: EvaluationContext): Record<string, EvaluationResult> {
    const results: Record<string, EvaluationResult> = {};
    if (!this.snapshot) {
      return results;
    }
    for (const key of Object.keys(this.snapshot.flags)) {
      results[key] = evaluateSnapshot(this.snapshot, key, context);
    }
    return results;
  }

  private requestJson(
    target: URL,
    headers: Record<string, string>
  ): Promise<{ statusCode: number; body: string }> {
    const transport = target.protocol === "https:" ? https : http;
    return new Promise((resolve, reject) => {
      const req = transport.request(
        target,
        { method: "GET", headers, agent: false },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode || 500,
              body: Buffer.concat(chunks).toString("utf8")
            });
          });
        }
      );
      req.on("error", reject);
      req.end();
    });
  }
}
