import { ServerResponse } from "http";
import { EnvironmentName, RulesetDeltaEvent } from "../shared/types";

interface SseSubscriber {
  id: string;
  environment?: EnvironmentName;
  res: ServerResponse;
}

export class SseStreamHub {
  private subscribers = new Map<string, SseSubscriber>();
  private ringBuffer: RulesetDeltaEvent[] = [];
  private readonly maxBufferSize: number;
  private nextEventId = 1;
  private subscriberSeq = 1;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(maxBufferSize = 200) {
    this.maxBufferSize = maxBufferSize;
    this.heartbeatTimer = setInterval(() => {
      for (const sub of this.subscribers.values()) {
        if (!sub.res.writableEnded) {
          sub.res.write(": keepalive\n\n");
        }
      }
    }, 15000);
    if (this.heartbeatTimer.unref) {
      this.heartbeatTimer.unref();
    }
  }

  subscribe(
    res: ServerResponse,
    environment?: EnvironmentName,
    lastEventId?: number
  ): () => void {
    const id = `sub_${this.subscriberSeq++}`;
    this.subscribers.set(id, { id, environment, res });

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write(": connected\n\n");

    if (typeof lastEventId === "number" && Number.isFinite(lastEventId) && lastEventId >= 0) {
      for (const event of this.ringBuffer) {
        if (event.id > lastEventId && (!environment || event.environment === environment)) {
          res.write(this.formatEvent(event));
        }
      }
    }

    return () => {
      this.subscribers.delete(id);
    };
  }

  publish(input: Omit<RulesetDeltaEvent, "id" | "timestamp">): RulesetDeltaEvent {
    const event: RulesetDeltaEvent = {
      id: this.nextEventId++,
      timestamp: new Date().toISOString(),
      ...input
    };
    this.ringBuffer.push(event);
    if (this.ringBuffer.length > this.maxBufferSize) {
      this.ringBuffer.shift();
    }

    const frame = this.formatEvent(event);
    for (const [id, sub] of this.subscribers.entries()) {
      if (sub.res.writableEnded) {
        this.subscribers.delete(id);
        continue;
      }
      if (!sub.environment || sub.environment === event.environment) {
        sub.res.write(frame);
      }
    }
    return event;
  }

  getBufferSnapshot(): RulesetDeltaEvent[] {
    return [...this.ringBuffer];
  }

  closeAll(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const sub of this.subscribers.values()) {
      if (!sub.res.writableEnded) {
        sub.res.end();
      }
    }
    this.subscribers.clear();
  }

  private formatEvent(event: RulesetDeltaEvent): string {
    return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  }
}
