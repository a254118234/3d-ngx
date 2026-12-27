import { describe, expect, it } from "vitest";

import { isRenderableHvacSequencePlant } from "./platform";

function plant(overrides: Record<string, unknown> = {}) {
  return {
    siteId: "site-1",
    siteName: "测试场站",
    customerName: "测试客户",
    heatingMode: true,
    modeLabel: "冬季制热序列群控",
    outdoorTempC: 2,
    outdoorRhPct: 50,
    wetBulbTempC: -1,
    effectiveThermalLoadKw: 100,
    softThermalLoadKw: 100,
    physicalThermalLoadKw: null,
    loadSourceMode: "SOFT_STANDBY_ESTIMATE",
    loadSourceLabel: "热备待命态",
    softMeterDeviationPct: 0,
    hostElecTotalKw: 0,
    auxPumpTowerElecKw: 0,
    plantTotalElecKw: 0,
    plantEer: 0,
    eerGradeLevel: "standby",
    eerGradeLabel: "热备静默",
    eerGradeAdvice: "",
    supplyWaterTempC: 44.6,
    returnWaterTempC: 40.1,
    waterDeltaTC: 4.5,
    softFlowM3h: 0,
    lowDeltaTSyndrome: false,
    hydraulicHealthNote: "",
    currentRunningCount: 0,
    currentAvgPlrPct: 0,
    optimalRunningCount: 1,
    optimalAvgPlrPct: 48,
    optimalExpectedElecKw: 0,
    optimalExpectedEer: 0,
    climateCompensatedSetpointC: 44,
    condenserTargetTempC: 35,
    decision: {
      actionCode: "HOLD",
      actionLabel: "保持",
      shouldSwitchNow: false,
      reason: "",
      instantPowerSavingKw: 0,
    },
    units: [{ deviceId: "device-1" }],
    interlockSteps: [],
    ...overrides,
  } as never;
}

describe("isRenderableHvacSequencePlant", () => {
  it("accepts a complete numeric plant", () => {
    expect(isRenderableHvacSequencePlant(plant())).toBe(true);
  });

  it("rejects an unmetered backend plant with nullable numeric fields", () => {
    expect(isRenderableHvacSequencePlant(plant({ effectiveThermalLoadKw: null }))).toBe(false);
  });

  it("rejects a plant without unit rows", () => {
    expect(isRenderableHvacSequencePlant(plant({ units: [] }))).toBe(false);
  });
});
