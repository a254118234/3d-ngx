import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

function walkFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(full) : [full];
  });
}

describe("security hardening contracts", () => {
  it("cutover script detects private-key material without embedding a PEM header", () => {
    const script = fs.readFileSync(path.join(repoRoot, "scripts/run-cloud-cutover.sh"), "utf8");
    for (const family of ["RSA", "OPENSSH", "EC", "DSA", "PGP"]) {
      expect(script).not.toContain(`-----BEGIN ${family} PRIVATE`);
    }
    expect(script).toContain("-----BEGIN [A-Z0-9][A-Z0-9 ]* KEY-----");
    expect(script).toContain("[REDACTED_PRIVATE_KEY_HEADER]");
  });

  it("passes the short-lived token to the host without forwarding the login password", () => {
    const bridge = fs.readFileSync(path.join(repoRoot, "apps/web/public/twin-api-bridge-v3.js"), "utf8");
    const host = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/features/scene-runtime/Original3dVisualHost.tsx"),
      "utf8",
    );
    expect(bridge).not.toContain("password: upass,\n              token: data.token");
    expect(host).not.toContain('typeof msg.password === "string"');
    expect(host).toContain('typeof msg.token === "string"');
    expect(host).toContain("connectGuard({");
  });

  it("keeps legacy demo identities out of operational scripts and test fixtures", () => {
    const legacyEmails = [
      ["tenant", "@126.com"].join(""),
      ["customer", "@126.com"].join(""),
      ["tj", "@126.com"].join(""),
      ["demo", "@126.com"].join(""),
    ];
    const scriptFiles = walkFiles(path.join(repoRoot, "scripts"))
      .filter((file) => file.endsWith(".mjs") || file.endsWith(".sh"));
    const fixtureFiles = [
      ...walkFiles(path.join(repoRoot, "apps/web/src")),
      ...walkFiles(path.join(repoRoot, "packages")),
    ].filter((file) => file.includes(".test."));
    for (const file of [...scriptFiles, ...fixtureFiles]) {
      const source = fs.readFileSync(file, "utf8");
      for (const marker of legacyEmails) expect(source).not.toContain(marker);
    }
    for (const file of scriptFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source).not.toContain(["1234", "5678"].join(""));
    }
  });
});
