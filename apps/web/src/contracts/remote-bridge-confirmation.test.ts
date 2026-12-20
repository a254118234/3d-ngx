import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const source = readFileSync(new URL("../../public/twin-api-bridge-v3.js", import.meta.url), "utf8");
const start = source.indexOf('    if (p === "/api/energy/control/project-switch-config"');
const end = source.indexOf('    if (p === "/api/energy/site-devices"', start);
const id = "11111111-1111-4111-8111-111111111111";

// Run the actual bridge handlers in isolation. The only transport is an in-memory stub.
function isolated(remote: unknown = null, query = "siteId=" + id + "&commandId=test") {
  const transport = vi.fn(async () => remote);
  const call = runInNewContext(
    '(async (p, method, body) => { const parseBody = () => body; ' + source.slice(start, end) + ' })', {
      URLSearchParams, u: new URL("https://test.invalid?" + query),
      tryGuardJson: transport, UUID_STRICT_RE: /^[a-f0-9-]{36}$/i, seed: {},
      jsonResponse: (data: unknown, status = 200) => ({ data, status }),
      resolveEffectiveCustomerId: (input: string) => input,
      ensureLivePlatformTopologySynced: async () => {},
    });
  return { call, transport };
}

it.each(["tune", "switch", "reset-alarm"])("never synthesizes a %s success or retries on timeout", async action => {
  const { call, transport } = isolated();
  const result = await call("/api/energy/control/" + action, "POST", { deviceId: id });
  expect(result).toMatchObject({ status: 503, data: { ok: false } });
  expect(result.data).not.toHaveProperty("commandId");
  expect(transport).toHaveBeenCalledTimes(1);
});

it.each(["GET", "POST"])("locks remote control on an unconfirmed configuration %s", async method => {
  const { call } = isolated();
  expect(await call("/api/energy/control/project-switch-config", method, { siteId: id, allowRemoteSwitch: true }))
    .toMatchObject({ status: 503, data: { ok: false, allowRemoteSwitch: false } });
});

it("rejects a response from another site, device or command", async () => {
  const { call } = isolated({ ok: true, allowRemoteSwitch: true, siteId: "x", deviceId: "y", commandId: "z" });
  expect((await call("/api/energy/control/project-switch-config", "GET")).status).toBe(503);
  expect((await call("/api/energy/control/tune", "POST", { deviceId: id })).status).toBe(503);
  expect((await call("/api/energy/control/receipt", "GET")).status).toBe(503);
});

it("preserves a confirmed response from the requested device", async () => {
  const data = { ok: true, deviceId: id, commandId: "test" };
  const { call } = isolated(data);
  expect(await call("/api/energy/control/switch", "POST", { deviceId: id })).toEqual({ status: 200, data });
});

const config = "/api/energy/control/project-switch-config";
const unset = { ok: true, customerId: id, allowRemoteSwitch: false, sourceScope: "default", supportsSiteOverride: true };
const projectOff = { customerId: id, applyToAllSites: true, allowRemoteSwitch: false };

it("sends one project-wide disable request from the default state and verifies its source", async () => {
  const { call, transport } = isolated(unset);
  transport.mockResolvedValueOnce(unset).mockResolvedValueOnce({ ...unset, sourceScope: "customer" });
  expect(await call(config, "POST", projectOff)).toMatchObject({ status: 200, data: { sourceScope: "customer" } });
  expect(transport).toHaveBeenCalledTimes(2);
  expect(transport).toHaveBeenLastCalledWith(config, expect.objectContaining({ method: "POST" }));
});

it.each([{ ...unset, supportsSiteOverride: undefined }, { ...unset, supportsSiteOverride: false },
  { ...unset, sourceScope: "site" }])("blocks unsupported or mismatched project reads and writes", async remote => {
  const { call, transport } = isolated(remote, "customerId=" + id);
  expect((await call(config, "GET")).status).toBe(503);
  expect((await call(config, "POST", projectOff)).status).toBe(503);
  expect(transport).not.toHaveBeenCalledWith(config, expect.objectContaining({ method: "POST" }));
});

it("blocks a site enable request when its project is disabled", async () => {
  const { call, transport } = isolated({ ...unset, siteId: id, sourceScope: "customer" });
  expect((await call(config, "POST", { siteId: id, applyToAllSites: false, allowRemoteSwitch: true })).status).toBe(503);
  expect(transport).toHaveBeenCalledTimes(1);
});

it.each([unset, { ...unset, sourceScope: "customer", supportsSiteOverride: undefined }])(
  "rejects a project save response lacking a confirmed explicit setting", async reply => {
    const { call, transport } = isolated();
    transport.mockResolvedValueOnce(unset).mockResolvedValueOnce(reply);
    expect((await call(config, "POST", projectOff)).status).toBe(503);
  });
