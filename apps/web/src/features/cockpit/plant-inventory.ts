// Site bindings identify devices, not evidence of commissioning or trusted metering.
// Contract-tested against public/seed/tianjiao-heatpump-2d-bindings.json.
export const tianjiaoId = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
export const isTianjiao = (siteId?: string) => siteId === tianjiaoId;
const carrierIds = new Set([
  "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc",
  "355d5030-f2bb-11f1-bfd6-d7a5a824d1bc",
  "360e77c0-f2bb-11f1-bfd6-d7a5a824d1bc",
  "36bbf5d0-f2bb-11f1-bfd6-d7a5a824d1bc",
  "375e2940-f2bb-11f1-bfd6-d7a5a824d1bc",
  "38095d60-f2bb-11f1-bfd6-d7a5a824d1bc",
  "38b70280-f2bb-11f1-bfd6-d7a5a824d1bc",
  "395872a0-f2bb-11f1-bfd6-d7a5a824d1bc",
  "3a024730-f2bb-11f1-bfd6-d7a5a824d1bc"
]);
export const isCarrierUnit = (id: unknown) => typeof id === "string" && carrierIds.has(id);
