import type { DataMode, RealBinding } from "../core/schema";
import { studioApi, type AuthHeadersConfig } from "../core/vfsClient";
import type { TelemetryValueMap } from "../stores/useStudioBusStore";

export interface DualDataBusCallbacks {
  onTelemetryUpdate: (entityId: string, values: Record<string, { ts: number; value: unknown }>) => void;
  onReplaceAll: (map: TelemetryValueMap) => void;
  onWsStatus: (connected: boolean) => void;
}

/**
 * Dual-mode data bus:
 * - 'real': connects to real-time IoT WS (/api/ws/plugins/telemetry)
 * - 'demo': loads static snapshot from /api/dashboard/{id}/snapshot (offline-capable)
 */
export class DualDataBus {
  private ws: WebSocket | null = null;
  private cmdIdToEntity = new Map<number, string>();
  private disposed = false;

  async start(
    mode: DataMode,
    dashboardId: string,
    bindings: RealBinding[],
    auth: AuthHeadersConfig,
    cb: DualDataBusCallbacks,
  ): Promise<void> {
    this.stop();
    this.disposed = false;

    if (mode === "demo") {
      cb.onWsStatus(false);
      const snap = await studioApi.getSnapshot(dashboardId, auth);
      const next: TelemetryValueMap = {};
      for (const [eid, item] of Object.entries(snap.payload.entities ?? {})) {
        next[eid] = {};
        for (const [k, pts] of Object.entries(item.latest ?? {})) {
          if (pts.length > 0) {
            next[eid][k] = { ts: pts[0].ts, value: pts[0].value };
          }
        }
      }
      cb.onReplaceAll(next);
      return;
    }

    // Real mode: WebSocket telemetry stream /api/ws/plugins/telemetry
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/api/ws/plugins/telemetry`;
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed) return;
      cb.onWsStatus(true);
      this.cmdIdToEntity.clear();
      const tsSubCmds = bindings.map((b, idx) => {
        const cmdId = idx + 1;
        this.cmdIdToEntity.set(cmdId, b.entityId);
        return {
          entityType: b.entityType,
          entityId: b.entityId,
          scope: "LATEST_TELEMETRY",
          cmdId,
          keys: b.keys.join(","),
        };
      });
      socket.send(JSON.stringify({ tsSubCmds }));
    };

    socket.onmessage = (event) => {
      if (this.disposed) return;
      try {
        const frame = JSON.parse(event.data as string) as {
          subscriptionId: number;
          data?: Record<string, Array<[number, unknown]>>;
        };
        const entityId = this.cmdIdToEntity.get(frame.subscriptionId);
        if (!entityId || !frame.data) return;
        const updates: Record<string, { ts: number; value: unknown }> = {};
        for (const [k, tuples] of Object.entries(frame.data)) {
          if (Array.isArray(tuples) && tuples.length > 0) {
            const [ts, value] = tuples[0];
            updates[k] = { ts, value };
          }
        }
        cb.onTelemetryUpdate(entityId, updates);
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onclose = () => {
      cb.onWsStatus(false);
    };
    socket.onerror = () => {
      cb.onWsStatus(false);
    };
  }

  stop(): void {
    this.disposed = true;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cmdIdToEntity.clear();
  }
}
