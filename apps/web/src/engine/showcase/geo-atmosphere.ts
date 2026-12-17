/**
 * 原版 `3d-visual` 物理天文日照 + 24h 连续轨迹 + 时段（黎明/白天/中午/黄昏/夜晚/深夜）
 * + 15 种气象环境（晴/少云/多云/阴/大风/小雨/大雨/雷阵雨/小雪/大雪/暴风雪/轻雾/浓雾/霾/浮尘）解算引擎。
 */

export type GeoPeriodId = "黎明" | "白天" | "中午" | "黄昏" | "夜晚" | "深夜";
export type Vec3Tuple = [number, number, number];

export interface WeatherPresetSpec {
  id: string;
  label: string;
  icon: string;
  cloud: number;
  cloudType: "cumulus" | "stratus" | "storm";
  visKm: number;
  sunMul: number;
  rain: number;
  snow: number;
  wet: number;
  snowCover: number;
  haze: number;
  dust: number;
  wind: number;
  windScale: number;
  windStreak?: number;
  lightning: number;
  sat: number;
}

export const WEATHER_PRESETS: WeatherPresetSpec[] = [
  { id: "clear", label: "晴", icon: "☀", cloud: 0.08, cloudType: "cumulus", visKm: 25, sunMul: 1.0, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0, dust: 0, wind: 0.15, windScale: 2, lightning: 0, sat: 1.0 },
  { id: "few_clouds", label: "少云", icon: "🌤", cloud: 0.25, cloudType: "cumulus", visKm: 25, sunMul: 0.96, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0, dust: 0, wind: 0.18, windScale: 2, lightning: 0, sat: 1.0 },
  { id: "partly_cloudy", label: "多云", icon: "⛅", cloud: 0.55, cloudType: "cumulus", visKm: 20, sunMul: 0.85, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0, dust: 0, wind: 0.22, windScale: 3, lightning: 0, sat: 0.96 },
  { id: "overcast", label: "阴", icon: "☁", cloud: 0.95, cloudType: "stratus", visKm: 12, sunMul: 0.22, rain: 0, snow: 0, wet: 0.05, snowCover: 0, haze: 0, dust: 0, wind: 0.24, windScale: 3, lightning: 0, sat: 0.75 },
  { id: "strong_wind", label: "大风", icon: "🌬", cloud: 0.42, cloudType: "cumulus", visKm: 18, sunMul: 0.88, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0.08, dust: 0.10, wind: 0.96, windScale: 8, windStreak: 0.92, lightning: 0, sat: 0.92 },
  { id: "light_rain", label: "小雨", icon: "🌦", cloud: 0.95, cloudType: "stratus", visKm: 6.5, sunMul: 0.15, rain: 0.42, snow: 0, wet: 0.76, snowCover: 0, haze: 0, dust: 0, wind: 0.28, windScale: 3, lightning: 0, sat: 0.65 },
  { id: "heavy_rain", label: "大雨", icon: "🌧", cloud: 1.0, cloudType: "storm", visKm: 2.4, sunMul: 0.07, rain: 0.90, snow: 0, wet: 1.0, snowCover: 0, haze: 0, dust: 0, wind: 0.56, windScale: 5, lightning: 0, sat: 0.54 },
  { id: "thunderstorm", label: "雷阵雨", icon: "⛈", cloud: 1.0, cloudType: "storm", visKm: 2.2, sunMul: 0.06, rain: 0.96, snow: 0, wet: 1.0, snowCover: 0, haze: 0, dust: 0, wind: 0.78, windScale: 7, windStreak: 0.45, lightning: 1.0, sat: 0.52 },
  { id: "light_snow", label: "小雪", icon: "🌨", cloud: 0.95, cloudType: "stratus", visKm: 5.2, sunMul: 0.18, rain: 0, snow: 0.48, wet: 0.15, snowCover: 0.58, haze: 0, dust: 0, wind: 0.26, windScale: 3, lightning: 0, sat: 0.60 },
  { id: "heavy_snow", label: "大雪", icon: "❄", cloud: 1.0, cloudType: "stratus", visKm: 1.3, sunMul: 0.08, rain: 0, snow: 0.95, wet: 0.20, snowCover: 0.96, haze: 0, dust: 0, wind: 0.52, windScale: 5, lightning: 0, sat: 0.50 },
  { id: "blizzard", label: "暴风雪", icon: "❄", cloud: 1.0, cloudType: "storm", visKm: 0.9, sunMul: 0.06, rain: 0, snow: 1.0, wet: 0.22, snowCover: 0.98, haze: 0.12, dust: 0, wind: 0.98, windScale: 9, windStreak: 0.88, lightning: 0, sat: 0.46 },
  { id: "mist", label: "轻雾", icon: "🌫", cloud: 0.62, cloudType: "stratus", visKm: 2.2, sunMul: 0.52, rain: 0, snow: 0, wet: 0.20, snowCover: 0, haze: 0.10, dust: 0, wind: 0.12, windScale: 1, lightning: 0, sat: 0.75 },
  { id: "dense_fog", label: "浓雾", icon: "🌫", cloud: 0.90, cloudType: "stratus", visKm: 0.36, sunMul: 0.18, rain: 0, snow: 0, wet: 0.35, snowCover: 0, haze: 0.16, dust: 0, wind: 0.10, windScale: 1, lightning: 0, sat: 0.46 },
  { id: "haze", label: "霾", icon: "😷", cloud: 0.55, cloudType: "stratus", visKm: 1.6, sunMul: 0.38, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0.82, dust: 0.18, wind: 0.18, windScale: 2, lightning: 0, sat: 0.56 },
  { id: "dust", label: "浮尘", icon: "🏜", cloud: 0.52, cloudType: "stratus", visKm: 1.2, sunMul: 0.32, rain: 0, snow: 0, wet: 0, snowCover: 0, haze: 0.22, dust: 0.88, wind: 0.86, windScale: 7, windStreak: 0.58, lightning: 0, sat: 0.58 },
];

export const CLEAR_WEATHER_FALLBACK: WeatherPresetSpec = WEATHER_PRESETS[0]!;

export const WEATHER_BY_ID: Record<string, WeatherPresetSpec> = Object.fromEntries(
  WEATHER_PRESETS.map((p) => [p.id, p]),
);

export const GEO_PERIOD_LIST: Array<{ id: GeoPeriodId; label: string; icon: string }> = [
  { id: "黎明", label: "黎明", icon: "🌅" },
  { id: "白天", label: "白天", icon: "🌤" },
  { id: "中午", label: "中午", icon: "☀" },
  { id: "黄昏", label: "黄昏", icon: "🌇" },
  { id: "夜晚", label: "夜晚", icon: "🌙" },
  { id: "深夜", label: "深夜", icon: "🌌" },
];

export interface LiveWeatherFeed {
  id: string;
  label: string;
  tempC: number | null;
  windScale: number;
  windSpeedKmh: number;
  source: string;
  receivedAt: number;
}

export function formatMinutesHHMM(mins: number): string {
  const m = ((Math.round(Number(mins) || 0) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function kelvinToLinearRgb(kelvin: number): Vec3Tuple {
  const t = Math.max(18, Math.min(90, kelvin / 100));
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(Math.max(1, t)) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(Math.max(1, t - 10)) - 305.04;
  const lin = (v: number) => Math.pow(Math.max(0, Math.min(1, v / 255)), 2.2);
  return [lin(r), lin(g), lin(b)];
}

export function computeSolarAnglesAtMinutes(localMinutes: number, latDeg: number, lonDeg: number, doy: number) {
  const rad = Math.PI / 180;
  const gamma = ((2 * Math.PI) / 365) * ((doy || 334) - 1 + (localMinutes / 60 - 12) / 24);
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const trueSolarMin = (((localMinutes + eqtime + 4.0 * lonDeg - 480.0) % 1440) + 1440) % 1440;
  const H = (trueSolarMin / 4.0 - 180.0) * rad;
  const phi = latDeg * rad;
  const sinEl = Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H)));
  const alt = Math.asin(sinEl);
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  const c = Math.cos(alt);
  return {
    elDeg: alt / rad,
    azDeg: az / rad,
    sunDir: [-Math.sin(az) * c, Math.sin(alt), Math.cos(az) * c] as Vec3Tuple,
  };
}

export function computeSunriseSunsetMinutes(latDeg: number, lonDeg: number, doy: number): {
  sunriseMin: number;
  sunsetMin: number;
  solarNoonMin: number;
} {
  let sr = 410;
  let ss = 1055;
  let prevEl = computeSolarAnglesAtMinutes(0, latDeg, lonDeg, doy).elDeg;
  let maxEl = prevEl;
  let noon = 740;
  for (let m = 5; m < 1440; m += 5) {
    const el = computeSolarAnglesAtMinutes(m, latDeg, lonDeg, doy).elDeg;
    if (el > maxEl) {
      maxEl = el;
      noon = m;
    }
    if (prevEl < 0 && el >= 0) sr = m;
    if (prevEl >= 0 && el < 0) ss = m;
    prevEl = el;
  }
  return { sunriseMin: sr, sunsetMin: ss, solarNoonMin: noon };
}

const FIXED_MOON_DIR: Vec3Tuple = (() => {
  const az = (-30 * Math.PI) / 180;
  const alt = 0.6;
  const c = Math.cos(alt);
  return [-Math.sin(az) * c, Math.sin(alt), Math.cos(az) * c];
})();

export interface GeoAtmosphereOptions {
  latitude?: number;
  longitude?: number;
  manualPeriod?: GeoPeriodId | null;
  manualSolarMinutes?: number | null;
  manualWeatherId?: string | null;
  manualWindScale?: number | null;
  liveFeed?: LiveWeatherFeed | null;
  forceLightningStartSec?: number | null;
  instantSnap?: boolean;
}

export class GeoAtmosphereController {
  private smoothAtm: Record<string, any> | null = null;
  private lastTickMs = performance.now();

  resetSmooth(): void {
    this.smoothAtm = null;
  }

  compute(opts: GeoAtmosphereOptions): Record<string, any> {
    const lat = Number(opts.latitude ?? 37.81);
    const lon = Number(opts.longitude ?? 112.56);
    const nowD = new Date();
    const doy = Math.max(
      1,
      Math.floor((nowD.getTime() - new Date(nowD.getFullYear(), 0, 1).getTime()) / 86400000) + 1,
    );
    const { sunriseMin: srMin, sunsetMin: ssMin, solarNoonMin } = computeSunriseSunsetMinutes(lat, lon, doy);

    const periodMinutes: Record<GeoPeriodId, number> = {
      黎明: srMin + 20,
      白天: Math.round(srMin + (solarNoonMin - srMin) * 0.58),
      中午: solarNoonMin,
      黄昏: ssMin - 15,
      夜晚: Math.min(ssMin + 150, 1320),
      深夜: 120,
    };

    let targetMin: number;
    let instantSnap = Boolean(opts.instantSnap);
    if (opts.manualSolarMinutes !== null && opts.manualSolarMinutes !== undefined && Number.isFinite(opts.manualSolarMinutes)) {
      targetMin = Number(opts.manualSolarMinutes);
      instantSnap = true;
    } else if (opts.manualPeriod) {
      targetMin = periodMinutes[opts.manualPeriod];
    } else {
      targetMin = nowD.getHours() * 60 + nowD.getMinutes() + nowD.getSeconds() / 60;
    }

    const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
    const smooth = (x: number) => {
      const t = clamp(x, 0, 1);
      return t * t * (3 - 2 * t);
    };
    const sstep = (a: number, b: number, x: number) => smooth((x - a) / (b - a));
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const mix3 = (a: readonly number[], b: readonly number[], t: number): Vec3Tuple => [
      lerp(a[0] ?? 0, b[0] ?? 0, t),
      lerp(a[1] ?? 0, b[1] ?? 0, t),
      lerp(a[2] ?? 0, b[2] ?? 0, t),
    ];

    let period: GeoPeriodId;
    if (opts.manualPeriod && (opts.manualSolarMinutes === null || opts.manualSolarMinutes === undefined)) {
      period = opts.manualPeriod;
    } else if (targetMin < srMin - 40 || targetMin >= 1380) {
      period = "深夜";
    } else if (targetMin < srMin + 75) {
      period = "黎明";
    } else if (Math.abs(targetMin - solarNoonMin) <= 65) {
      period = "中午";
    } else if (targetMin < ssMin - 75) {
      period = "白天";
    } else if (targetMin < ssMin + 40) {
      period = "黄昏";
    } else {
      period = "夜晚";
    }

    const sol = computeSolarAnglesAtMinutes(targetMin, lat, lon, doy);
    const el = sol.elDeg;

    const feedFresh = Boolean(opts.liveFeed && Date.now() - opts.liveFeed.receivedAt < 180 * 60 * 1000);
    const autoWxId = feedFresh && opts.liveFeed ? opts.liveFeed.id : "clear";
    const wxId = opts.manualWeatherId || autoWxId;
    const canonWx: WeatherPresetSpec = WEATHER_BY_ID[wxId] ?? CLEAR_WEATHER_FALLBACK;

    const effWindScale =
      opts.manualWindScale !== null && opts.manualWindScale !== undefined && Number.isFinite(opts.manualWindScale)
        ? Number(opts.manualWindScale)
        : !opts.manualWeatherId && feedFresh && opts.liveFeed
          ? opts.liveFeed.windScale
          : canonWx.windScale;

    const scaleWindNorm = effWindScale >= 1 ? clamp(effWindScale / 9.0, 0.08, 1.0) : 0.04;
    const wWind =
      opts.manualWindScale !== null && opts.manualWindScale !== undefined
        ? scaleWindNorm
        : Math.max(canonWx.wind, effWindScale >= 4 ? scaleWindNorm : 0);
    const wWindStreak =
      opts.manualWindScale !== null && opts.manualWindScale !== undefined
        ? effWindScale >= 5
          ? clamp((effWindScale - 4) / 5.5, 0.18, 1.0)
          : 0
        : canonWx.windStreak ?? (wWind >= 0.62 ? (wWind - 0.5) * 1.6 : 0);

    const wCloud = canonWx.cloud;
    const wType = canonWx.cloudType;
    const wVis = canonWx.visKm;
    const wSun = canonWx.sunMul;
    const wRain = canonWx.rain;
    const wSnow = canonWx.snow;
    const wWet = Math.max(canonWx.wet, wRain * 0.9);
    const wSnowCov = wSnow > 0.05 ? clamp(0.35 + wSnow) : canonWx.snowCover;
    const wHaze = canonWx.haze;
    const wDust = canonWx.dust;
    const wLight = canonWx.lightning;
    const wSat = canonWx.sat;

    const day = sstep(-6, 8, el);
    const night = 1 - sstep(-8, 2, el);
    const overcast = sstep(0.6, 1.0, wCloud);
    const seasonShiftK = doy < 75 || doy > 320 ? 260 : doy > 160 && doy < 245 ? -120 : 0;
    let K = lerp(2300, 5850, sstep(0, 38, el)) + seasonShiftK;
    if (period === "中午") K = Math.max(K, 5750);
    K = lerp(K, 6800, overcast * 0.8);
    const sunCol = kelvinToLinearRgb(clamp(K, 1850, 8800));
    const rawSunI = day * wSun * lerp(1.6, 3.85, sstep(2, 42, el)) * (1 - wHaze * 0.5) * (1 - wDust * 0.6);
    const sunVis = clamp((el + 0.5) / 1.5, 0, 1);

    const clearZen: Vec3Tuple =
      el > 0
        ? mix3([0.06, 0.18, 0.55], [0.07, 0.28, 0.76], sstep(5, 45, el))
        : mix3([0.004, 0.008, 0.025], [0.05, 0.12, 0.38], sstep(-12, 0, el));
    const clearHorAway: Vec3Tuple =
      el > 0
        ? mix3([0.42, 0.47, 0.64], [0.40, 0.62, 0.92], sstep(4, 30, el))
        : mix3([0.012, 0.02, 0.05], [0.30, 0.28, 0.45], sstep(-12, 0, el));
    const clearHorSun: Vec3Tuple =
      el > -8
        ? mix3(mix3([0.25, 0.10, 0.10], [1.0, 0.45, 0.18], sstep(-8, 1, el)), [0.70, 0.78, 0.92], sstep(6, 28, el))
        : [0.012, 0.02, 0.05];
    const grey = (v: number): Vec3Tuple => [v, v * 1.02, v * 1.08];
    const ocVal = lerp(0.015, 0.42, day) * lerp(1.0, 0.55, sstep(0.9, 1.0, wCloud) * (wType === "storm" ? 1.0 : 0.5));
    let zen = mix3(clearZen, grey(ocVal * 0.85), overcast);
    let horA = mix3(clearHorAway, grey(ocVal), overcast);
    let horS = mix3(clearHorSun, grey(ocVal * 1.05), overcast);

    const hazeCol: Vec3Tuple = [0.60, 0.56, 0.46];
    const dustCol: Vec3Tuple = [0.70, 0.50, 0.30];
    const baseFogCol = mix3(grey(lerp(0.02, 0.62, day)), horA, 0.3);
    const fogDensityRaw = Math.max(1.98 / (Math.max(0.14, wVis) * 1000.0), 0.00022);
    let fogColor = mix3(mix3(horA, horS, 0.35), baseFogCol, sstep(10, 1, wVis));
    fogColor = mix3(fogColor, [hazeCol[0] * lerp(0.06, 1.0, day), hazeCol[1] * lerp(0.06, 1.0, day), hazeCol[2] * lerp(0.06, 1.0, day)], wHaze * 0.85);
    fogColor = mix3(fogColor, [dustCol[0] * lerp(0.06, 1.0, day), dustCol[1] * lerp(0.06, 1.0, day), dustCol[2] * lerp(0.06, 1.0, day)], wDust * 0.90);
    zen = mix3(zen, fogColor, clamp(sstep(6, 0.5, wVis) + wHaze * 0.6 + wDust * 0.8));
    horA = mix3(horA, fogColor, clamp(sstep(10, 1.0, wVis) + wHaze + wDust));
    horS = mix3(horS, fogColor, clamp(sstep(10, 1.0, wVis) + wHaze + wDust));

    const localH = (targetMin % 1440) / 60.0;
    const deep = localH >= 0 && localH < 5.0 ? 1.0 - 0.55 * sstep(0, 1.5, localH) * (1.0 - sstep(4.0, 5.0, localH)) : 1.0;
    const dimDeg = overcast * 3.0 + sstep(10, 1, wVis) * 2.0 + wHaze * 2.0 + wDust * 2.0;
    let streetLights =
      period === "黎明" || period === "白天" || period === "中午"
        ? 0.0
        : period === "夜晚" || period === "深夜"
          ? 1.0
          : clamp(1.0 - sstep(-6, 4, el - Math.min(5, dimDeg)));
    if (period === "黄昏") streetLights = Math.max(streetLights, clamp(1.0 - sstep(-2, 8, el)));
    const windowLit = clamp(Math.max(1.0 - sstep(-3, 6, el), overcast * 0.35 * day + wHaze * 0.2)) * deep;

    const badWx = clamp(1.0 - wSun, 0, 1);
    const isPrecipWx = wRain > 0.02 || wSnow > 0.02;
    const fogBase = 0.00022;
    const fogMax = isPrecipWx ? 0.00125 : 0.0048;
    const fogK = isPrecipWx ? 0.45 : wVis <= 3.5 ? 0.86 : 0.58;
    const fogDensityMeter =
      fogDensityRaw <= fogBase ? fogDensityRaw : Math.min(fogMax, fogBase + (fogDensityRaw - fogBase) * fogK);
    const bldFog = isPrecipWx ? 0.42 : wVis <= 0.8 ? 0.72 : wVis <= 3.2 ? 0.60 : 0.52;
    const sunFloor =
      day *
      (isPrecipWx ? 0.42 : wVis <= 1.0 ? 0.22 : 0.38) *
      lerp(1.6, 3.6, sstep(2, 40, el)) *
      (1 - wHaze * 0.32) *
      (1 - wDust * 0.40);
    const sunIntensity = Math.max(rawSunI, sunFloor) * sunVis;
    const moonIntensity = night * 0.38 * (1 - overcast * 0.78);
    const ambient0 = lerp(0.06, 0.90, day) * lerp(1.0, 1.15, overcast) + night * 0.05 + badWx * day * 0.15;
    const ambient = ambient0 + 0.22 * streetLights;
    const exposure = lerp(1.35, 0.84, day) * lerp(1.0, 1.24, overcast * day) * (1.0 + 0.22 * night);
    const rawSat = wSat * lerp(1.0, 0.86, night);
    const saturation = 1.0 - (1.0 - rawSat) * 0.55;
    const fogMurk = clamp(
      (3.0 - Math.log10(1.98 / Math.max(1e-5, fogDensityMeter))) * 0.68 + wHaze * 0.78 + wDust * 0.88,
      0,
      1,
    );
    const grassSeason: Vec3Tuple = doy < 75 || doy > 325 ? [0.22, 0.27, 0.14] : doy > 275 ? [0.28, 0.30, 0.13] : [0.15, 0.27, 0.11];
    const wWarm = clamp((5200 - K) / 3000, 0, 1);
    const foliageColor: Vec3Tuple = [0.11 * (1 - 0.35 * wWarm), 0.29 * (1 + 0.12 * wWarm), 0.10 * (1 + 0.85 * wWarm)];
    const skyRefl: Vec3Tuple = [
      (horA[0] * 0.6 + zen[0] * 0.4) * 0.9,
      (horA[1] * 0.6 + zen[1] * 0.4) * 0.9,
      (horA[2] * 0.6 + zen[2] * 0.4) * 0.9,
    ];

    const nowPerf = performance.now();
    const dtSec = Math.min(0.1, Math.max(0.001, (nowPerf - this.lastTickMs) * 0.001));
    this.lastTickMs = nowPerf;
    const simSec = nowPerf * 0.001;

    let flashVal = 0.0;
    let flashSeed = 0.0;
    if (wLight > 0.01 || (opts.forceLightningStartSec && simSec - opts.forceLightningStartSec < 1.15)) {
      if (opts.forceLightningStartSec && simSec - opts.forceLightningStartSec < 1.15) {
        const fk = simSec - opts.forceLightningStartSec - 0.08;
        flashSeed = Math.floor(opts.forceLightningStartSec * 10.0);
        if (fk >= 0) {
          flashVal =
            Math.exp(-fk * 10.5) +
            (fk > 0.13 ? 0.90 * Math.exp(-(fk - 0.13) * 13.0) : 0.0) +
            (fk > 0.27 ? 0.58 * Math.exp(-(fk - 0.27) * 15.0) : 0.0);
        }
      }
      if (wLight > 0.01) {
        const slot = Math.floor(simSec / 2.35);
        const h = Math.abs(Math.sin(slot * 91.7) * 43758.5) % 1;
        if (h <= wLight * 0.78) {
          const k = simSec - slot * 2.35 - h * 0.85;
          if (k >= 0) {
            const pFlash =
              Math.exp(-k * 10.5) +
              (k > 0.12 ? 0.86 * Math.exp(-(k - 0.12) * 13.5) : 0.0) +
              (k > 0.25 ? 0.52 * Math.exp(-(k - 0.25) * 16.0) : 0.0);
            if (pFlash > flashVal) {
              flashVal = pFlash;
              flashSeed = slot;
            }
          }
        }
      }
      flashVal = Math.min(1.35, flashVal);
    }

    const flashClamp = Math.min(1.0, flashVal);
    const effSunColor = flashClamp > 0.01 ? mix3(sunCol, [0.84, 0.90, 1.0], Math.min(0.88, flashClamp * 0.75)) : sunCol;
    const effSunDir: Vec3Tuple = flashClamp > 0.08 ? [0.22, 0.88, 0.42] : sol.sunDir;
    const effSkyRefl: Vec3Tuple = [
      skyRefl[0] + 0.76 * flashVal * 0.58,
      skyRefl[1] + 0.86 * flashVal * 0.58,
      skyRefl[2] + 1.0 * flashVal * 0.58,
    ];

    const targetAtm: Record<string, any> = {
      isPhysicalAtm: true,
      period,
      targetMin,
      sunriseText: formatMinutesHHMM(srMin),
      sunsetText: formatMinutesHHMM(ssMin),
      solarNoonText: formatMinutesHHMM(solarNoonMin),
      periodMinutes,
      wx: { ...canonWx, windScale: effWindScale },
      elDeg: el,
      kelvin: K,
      day,
      night,
      zenith: zen,
      horizon: horA,
      horizonAway: horA,
      horizonSun: horS,
      nadir: [horA[0] * 0.45, horA[1] * 0.45, horA[2] * 0.5],
      glow: horS,
      nebula: zen,
      sunDir: effSunDir,
      moonDir: FIXED_MOON_DIR,
      sunColor: effSunColor,
      sunIntensity: sunIntensity + flashVal * 2.45,
      moonIntensity,
      ambient,
      ambient0,
      hemiSky: zen.map((v) => Math.min(1.0, (v * 1.6 + 0.2 * day) * 0.5 + 0.5 * (0.3 + 0.5 * day) + flashVal * 0.35)),
      hemiGround: [0.22, 0.22, 0.20],
      hemiIntensity: ambient * 0.56 + flashVal * 2.85,
      exposure,
      saturation,
      starAmt: night * (1.0 - wCloud) * (1.0 - wHaze),
      cloudAmt: wCloud,
      cloudStratus: wType === "stratus" ? 1.0 : wType === "storm" ? 0.55 : 0.0,
      cloudStorm: wType === "storm" ? sstep(0.7, 1.0, wCloud) : 0.0,
      cityGlow: night,
      fogMurk,
      fogColor,
      fogDensityMeter,
      fogDensity: fogDensityMeter,
      bldFog,
      wetness: wWet * 0.92,
      snowCover: wSnowCov * 0.85,
      windowLit,
      streetLights,
      nightLit: streetLights,
      outerNight: 0.35 * night,
      grassColor: grassSeason,
      foliageColor,
      skyRefl: effSkyRefl,
      wind: wWind,
      windStreak: wWindStreak,
      windScale: effWindScale,
      windVec: [
        Math.cos((300 * Math.PI) / 180) * (0.3 + wWind * 1.65),
        Math.sin((300 * Math.PI) / 180) * (0.3 + wWind * 1.65),
      ],
      rain: wRain * 0.92,
      snow: wSnow * 0.86,
      dust: wDust,
      haze: wHaze,
      mist: wVis <= 3.5 && wRain < 0.02 && wSnow < 0.02 && wDust < 0.12 ? clamp((4.2 - wVis) / 3.6, 0.34, 0.96) : 0.0,
      flash: flashVal,
      flashSeed,
    };

    if (!this.smoothAtm || instantSnap) {
      this.smoothAtm = targetAtm;
    } else {
      const alpha = 1.0 - Math.exp(-dtSec / 0.26);
      const blendArr = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v + ((b[i] ?? v) - v) * alpha);
      const norm3 = (v: readonly number[]): Vec3Tuple => {
        const vx = v[0] ?? 0;
        const vy = v[1] ?? 0;
        const vz = v[2] ?? 0;
        const L = Math.hypot(vx, vy, vz) || 1;
        return [vx / L, vy / L, vz / L];
      };
      const prev = this.smoothAtm;
      this.smoothAtm = {
        ...targetAtm,
        day: lerp(prev.day, targetAtm.day, alpha),
        night: lerp(prev.night, targetAtm.night, alpha),
        zenith: blendArr(prev.zenith, targetAtm.zenith),
        horizon: blendArr(prev.horizon, targetAtm.horizon),
        horizonAway: blendArr(prev.horizonAway, targetAtm.horizonAway),
        horizonSun: blendArr(prev.horizonSun, targetAtm.horizonSun),
        nadir: blendArr(prev.nadir, targetAtm.nadir),
        sunDir: norm3(blendArr(prev.sunDir, targetAtm.sunDir)),
        sunColor: blendArr(prev.sunColor, targetAtm.sunColor),
        sunIntensity: lerp(prev.sunIntensity, targetAtm.sunIntensity, alpha),
        moonIntensity: lerp(prev.moonIntensity, targetAtm.moonIntensity, alpha),
        ambient: lerp(prev.ambient, targetAtm.ambient, alpha),
        ambient0: lerp(prev.ambient0, targetAtm.ambient0, alpha),
        hemiSky: blendArr(prev.hemiSky, targetAtm.hemiSky),
        hemiIntensity: lerp(prev.hemiIntensity, targetAtm.hemiIntensity, alpha),
        exposure: lerp(prev.exposure, targetAtm.exposure, alpha),
        saturation: lerp(prev.saturation, targetAtm.saturation, alpha),
        cloudAmt: lerp(prev.cloudAmt, targetAtm.cloudAmt, alpha),
        wetness: lerp(prev.wetness, targetAtm.wetness, alpha),
        snowCover: lerp(prev.snowCover, targetAtm.snowCover, alpha),
        windowLit: lerp(prev.windowLit, targetAtm.windowLit, alpha),
        streetLights: lerp(prev.streetLights, targetAtm.streetLights, alpha),
        nightLit: lerp(prev.nightLit, targetAtm.nightLit, alpha),
        wind: lerp(prev.wind, targetAtm.wind, alpha),
        windStreak: lerp(prev.windStreak || 0, targetAtm.windStreak || 0, alpha),
        rain: lerp(prev.rain, targetAtm.rain, alpha),
        snow: lerp(prev.snow, targetAtm.snow, alpha),
      };
    }

    return this.smoothAtm;
  }
}

function mapWmoCodeToPresetId(code: number, windSpeedKmh: number): string {
  if (code >= 95) return "thunderstorm";
  if (code === 75 || code === 77 || code === 86) return windSpeedKmh >= 38 ? "blizzard" : "heavy_snow";
  if (code >= 71 && code <= 85) return "light_snow";
  if (code === 65 || code === 82) return "heavy_rain";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 81)) return "light_rain";
  if (code === 45 || code === 48) return "dense_fog";
  if (windSpeedKmh >= 39) return "strong_wind";
  if (code === 3) return "overcast";
  if (code === 2) return "partly_cloudy";
  if (code === 1) return "few_clouds";
  return "clear";
}

function kmhToBeaufort(kmh: number): number {
  if (!Number.isFinite(kmh) || kmh < 1) return 0;
  if (kmh < 6) return 1;
  if (kmh < 12) return 2;
  if (kmh < 20) return 3;
  if (kmh < 29) return 4;
  if (kmh < 39) return 5;
  if (kmh < 50) return 6;
  if (kmh < 62) return 7;
  if (kmh < 75) return 8;
  if (kmh < 89) return 9;
  return 10;
}

export async function fetchOpenMeteoWeather(lat = 37.81, lon = 112.56): Promise<LiveWeatherFeed | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,weather_code,wind_speed_10m&timezone=Asia%2FShanghai`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const cur = json?.current;
    if (!cur) return null;
    const tempC = Number.isFinite(Number(cur.temperature_2m)) ? Number(cur.temperature_2m) : null;
    const windSpeedKmh = Number(cur.wind_speed_10m || 0);
    const windScale = kmhToBeaufort(windSpeedKmh);
    const id = mapWmoCodeToPresetId(Number(cur.weather_code ?? 0), windSpeedKmh);
    const preset: WeatherPresetSpec = WEATHER_BY_ID[id] ?? CLEAR_WEATHER_FALLBACK;
    return {
      id,
      label: preset.label,
      tempC,
      windScale,
      windSpeedKmh,
      source: "open_meteo_live",
      receivedAt: Date.now(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
