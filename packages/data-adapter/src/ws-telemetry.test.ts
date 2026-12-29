import { describe, expect, it } from "vitest";
import { WsTelemetryChannel } from "./ws-telemetry";

describe("WsTelemetryChannel", () => {
  class FakeSocket {
    static all: FakeSocket[] = [];
    readonly listeners = new Map<string, Array<(event?: unknown) => void>>();
    readonly sent: string[] = [];
    closed = false;

    constructor(readonly url: string) {
      FakeSocket.all.push(this);
    }

    addEventListener(type: string, listener: (event?: unknown) => void): void {
      const list = this.listeners.get(type) ?? [];
      list.push(listener);
      this.listeners.set(type, list);
    }

    send(data: string): void {
      this.sent.push(data);
    }

    close(): void {
      this.closed = true;
      this.emit("close");
    }

    emit(type: string, event?: unknown): void {
      for (const listener of this.listeners.get(type) ?? []) listener(event);
    }
  }

  it("ignores late events from a socket superseded by a newer subscription", () => {
    const holder = globalThis as unknown as { WebSocket?: unknown };
    const original = holder.WebSocket;
    const values: unknown[] = [];
    const statuses: string[] = [];
    holder.WebSocket = FakeSocket;
    FakeSocket.all = [];

    try {
      const channel = new WsTelemetryChannel({
        baseUrl: "/api",
        token: "token",
        onValue: (row) => values.push(row),
        onStatus: (status) => statuses.push(status),
      });

      channel.open([{ deviceId: "old-device", keys: ["temperature"] }]);
      const oldSocket = FakeSocket.all[0]!;
      channel.open([{ deviceId: "current-device", keys: ["temperature"] }]);
      const currentSocket = FakeSocket.all[1]!;

      oldSocket.emit("open");
      oldSocket.emit("message", {
        data: JSON.stringify({
          update: [{
            entityId: { id: "old-device" },
            latest: { TIME_SERIES: { temperature: { ts: 1, value: 10 } } },
          }],
        }),
      });
      oldSocket.emit("error");
      oldSocket.emit("close");
      expect(oldSocket.sent).toHaveLength(0);
      expect(values).toEqual([]);
      expect(statuses).toEqual(["connecting", "connecting"]);

      currentSocket.emit("open");
      currentSocket.emit("message", {
        data: JSON.stringify({
          update: [{
            entityId: { id: "current-device" },
            latest: { TIME_SERIES: { temperature: { ts: 2, value: 20 } } },
          }],
        }),
      });
      expect(currentSocket.sent).toHaveLength(1);
      expect(values).toEqual([{
        deviceId: "current-device",
        key: "temperature",
        value: 20,
        ts: 2,
      }]);

      channel.close();
      expect(statuses).toEqual(["connecting", "connecting", "open", "closed"]);
    } finally {
      holder.WebSocket = original;
    }
  });
});
