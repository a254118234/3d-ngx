import type { DataMode, RealBinding } from "../core/schema";
import { studioApi, type AuthHeadersConfig } from "../core/vfsClient";
import type { TelemetryValueMap } from "../stores/useStudioBusStore";

export interface DualDataBusCallbacks {
  onTelemetryUpdate: (entityId: string, values: Record<string, { ts: number; value: unknown }>) => void;
  onReplaceAll: (map: TelemetryValueMap) => void;
  onWsStatus: (connected: boolean) => void;
}

/**
 * ThingsBoard v2 `ENTITY_DATA` Dual-mode Data Bus:
 * - 'real': connects to ThingsBoard `/api/ws?token=...` using v2 `ENTITY_DATA` subscription commands
 *   (identical to `packages/data-adapter/src/ws-telemetry.ts`).
 * - 'demo': loads static snapshot from `/api/energy/topologies/{id}/snapshot`.
 */
export class DualDataBus {
  private ws: WebSocket | null = null;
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
        const entityMap: Record<string, { ts: number; value: unknown }> = {};
        for (const [k, pts] of Object.entries(item.latest ?? {})) {
          const firstPt = pts[0];
          if (firstPt) {
            entityMap[k] = { ts: firstPt.ts, value: firstPt.value };
          }
        }
        next[eid] = entityMap;
      }
      cb.onReplaceAll(next);
      return;
    }

    if (bindings.length === 0) {
      cb.onWsStatus(false);
      cb.onReplaceAll({});
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const tokenParam = auth.token ? `?token=${encodeURIComponent(auth.token)}` : "";
    const wsUrl = `${protocol}//${window.location.host}/api/ws${tokenParam}`;
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed) return;
      cb.onWsStatus(true);
      const cmds = bindings.map((b, idx) => ({
        type: "ENTITY_DATA",
        cmdId: idx + 1,
        query: {
          entityFilter: { type: "entityList", entityType: b.entityType, entityList: [b.entityId] },
          pageLink: { pageSize: 10, page: 0, textSearch: null, sortOrder: null },
          entityFields: [],
          latestValues: b.keys.map((key) => ({ type: "TIME_SERIES", key })),
        },
      }));
      socket.send(JSON.stringify({ cmds }));
    };

    socket.onmessage = (event) => {
      if (this.disposed) return;
      try {
        const frame = JSON.parse(event.data as string) as {
          data?: { data?: Array<{ entityId?: { id?: string }; latest?: { TIME_SERIES?: Record<string, { ts?: number; value?: unknown }> } }> };
          update?: Array<{
            entityId?: { id?: string };
            latest?: { TIME_SERIES?: Record<string, { ts?: number; value?: unknown }> };
            timeseries?: Record<string, Array<{ ts?: number; value?: unknown }>>;
          }>;
        };
        const ingestEntity = (entity: {
          entityId?: { id?: string };
          latest?: { TIME_SERIES?: Record<string, { ts?: number; value?: unknown }> };
          timeseries?: Record<string, Array<{ ts?: number; value?: unknown }>>;
        }) => {
          const eid = entity.entityId?.id;
          if (!eid) return;
          const updates: Record<string, { ts: number; value: unknown }> = {};
          for (const [k, cell] of Object.entries(entity.latest?.TIME_SERIES ?? {})) {
            if (cell) updates[k] = { ts: cell.ts ?? Date.now(), value: cell.value };
          }
          for (const [k, pts] of Object.entries(entity.timeseries ?? {})) {
            const first = Array.isArray(pts) ? pts[0] : undefined;
            if (first) updates[k] = { ts: first.ts ?? Date.now(), value: first.value };
          }
          if (Object.keys(updates).length > 0) {
            cb.onTelemetryUpdate(eid, updates);
          }
        };
        for (const row of frame.data?.data ?? []) ingestEntity(row);
        for (const row of frame.update ?? []) ingestEntity(row);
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
  }
}
