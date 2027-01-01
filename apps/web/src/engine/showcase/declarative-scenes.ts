/* eslint-disable */
import type { BindableSignal, HmiDevice, HmiPipe, ParsedHmiScene, SceneEntity } from "@idt/shared-types";

/**
 * 原版 `3d-visual` (`SX5H_SEED_VERSION = 13` + `hvac-3d-showcase`) 声明式三维场景权威规格：
 *   1. 医院 · 全院区总览 (`/models/sx5h_real_campus.glb` + 20栋楼宇层切/B1机房下钻 + 周边路网双湖景 + 太原天文昼夜与气象)
 *   2. 医院 · 10号楼地下冷热源机房 (`/models/sx5h_basement_plant.glb` + 二层钢结构格栅平台 + 112路6色管网 + 7大分类32台设备台账)
 *   3. 天骄科技园 · 风冷热泵冷热机柜组 (`/models/tianjiao.glb` + 9台开利 30RQ130VHS + 红蓝供回水管件贴合跟色 + 贴面流向箭头，无多余园区场景)
 */

export interface ShowcaseSceneSpec {
  id: string;
  kind: "sx5h-campus" | "sx5h-basement" | "tianjiao-chiller" | "generic-plant" | "generic-campus";
  name: string;
  modelType: "glb" | "splat" | "lcc2";
  modelUrl: string;
  floorSliceEnabled?: boolean;
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number; space?: "model" | "norm" | "world" };
  viewPresets: Array<{ id: string; label: string; pos: [number, number, number]; target: [number, number, number]; space?: string }>;
  campusEnv: Record<string, any> | null;
  plantEnv: Record<string, any> | null;
  objectBindings: Array<Record<string, any>>;
  equipmentCatalog: Array<Record<string, any>>;
}

export const SX5H_REAL_CAMPUS_SCENE_SPEC: ShowcaseSceneSpec = {
  "id": "scene-sx5h-real-campus",
  "kind": "sx5h-campus",
  "name": "医院 · 全院区总览",
  "modelType": "glb",
  "modelUrl": "/models/sx5h_real_campus.glb",
  "floorSliceEnabled": true,
  "camera": {
    "position": [
      228.0,
      132.0,
      16.0
    ],
    "target": [
      -6.0,
      4.0,
      -4.0
    ],
    "fov": 40.0,
    "space": "model"
  },
  "viewPresets": [
    {
      "id": "bird",
      "label": "鸟瞰全景",
      "pos": [
        228.0,
        132.0,
        16.0
      ],
      "target": [
        -6.0,
        4.0,
        -4.0
      ],
      "space": "model"
    },
    {
      "id": "b10",
      "label": "10号住院楼",
      "pos": [
        -2.0,
        34.0,
        -18.0
      ],
      "target": [
        -54.0,
        22.0,
        -78.0
      ],
      "space": "model"
    },
    {
      "id": "park",
      "label": "学府公园湖景",
      "pos": [
        104.0,
        26.0,
        44.0
      ],
      "target": [
        56.0,
        1.0,
        -6.0
      ],
      "space": "model"
    },
    {
      "id": "east_gate",
      "label": "东门主入口",
      "pos": [
        132.0,
        22.0,
        -45.0
      ],
      "target": [
        68.0,
        4.0,
        -47.0
      ],
      "space": "model"
    }
  ],
  "campusEnv": {
    "geoSkyEnabled": true,
    "weatherSite": "sxwy",
    "city": "医院",
    "latitude": 37.81,
    "longitude": 112.56,
    "loaderSpec": {
      "style": "campus-lineart",
      "linesUrl": "/models/sx5h_campus_lines.json",
      "bounds3d": [
        -85.711,
        -4.5,
        -98.592,
        89.438,
        44.44,
        102.278
      ],
      "mode": "B"
    },
    "roofPlant": {
      "version": "roof-plant-1",
      "building": "B10",
      "roofY": 41.81,
      "frame": {
        "origin": [
          -76.96,
          -64.19
        ]
      },
      "plinth": {
        "sw": [
          31.09,
          0.65
        ],
        "ne": [
          45.48,
          10.15
        ],
        "h": 0.3
      },
      "module": {
        "size": [
          1.19,
          2.6,
          1.18
        ],
        "face": "north"
      },
      "modules": [
        {
          "id": 1,
          "x": -32.925,
          "z": -66.99
        },
        {
          "id": 2,
          "x": -35.98,
          "z": -66.99
        },
        {
          "id": 3,
          "x": -38.79,
          "z": -66.99
        },
        {
          "id": 4,
          "x": -41.7,
          "z": -66.99
        },
        {
          "id": 5,
          "x": -44.425,
          "z": -66.99
        },
        {
          "id": 6,
          "x": -32.925,
          "z": -72.19
        },
        {
          "id": 7,
          "x": -35.98,
          "z": -72.19
        }
      ],
      "towers": [
        {
          "id": "CT",
          "x": -50.425,
          "z": -71.295,
          "size": [
            2.34,
            5.17,
            2.93
          ],
          "fansN": [
            6.095,
            8.115
          ],
          "fanR": 0.92
        }
      ],
      "hideOld": {
        "meshes": [
          "fan"
        ],
        "maskMaterials": [
          "metal",
          "slab",
          "glass"
        ],
        "yAbove": 41.79,
        "rects": [
          [
            -74.6,
            -67.3,
            -71.1,
            -67.2
          ],
          [
            -55.2,
            -31.9,
            -67.2,
            -65.45
          ]
        ]
      }
    },
    "surroundingPlan": {
      "version": "site-plan-2",
      "highlight": {
        "level": "strong"
      },
      "focusBuildings": [
        "B10"
      ],
      "groundExtentM": 16000.0,
      "mountains": {
        "enabled": true,
        "segments": 256,
        "radiusM": 9500.0,
        "skirtM": 2600.0,
        "baseHeightM": 60.0,
        "westPullM": 1500.0,
        "eastPullM": 800.0,
        "westBoostM": 520.0,
        "eastBoostM": 260.0
      },
      "outer": {
        "grid": false,
        "maxPlots": 70,
        "bands": [
          [
            -420.0,
            90.0,
            152.0,
            200.0
          ],
          [
            -420.0,
            90.0,
            -160.0,
            -118.0
          ],
          [
            132.0,
            170.0,
            96.0,
            160.0
          ]
        ],
        "farCityPlots": 180
      },
      "grid": {
        "step": 160.0,
        "x0": 109.06,
        "z0": 123.4
      },
      "paving": {
        "minX": -85.71,
        "maxX": 86.06,
        "minZ": -98.59,
        "maxZ": 99.4
      },
      "sidewalk": 3.0,
      "mask": [
        -531.0,
        89.06,
        -114.59,
        102.4
      ],
      "roads": [
        {
          "name": "学府街",
          "axis": "x",
          "c0": 102.4,
          "dir": 1,
          "from": -1500.0,
          "to": 1500.0,
          "width": 42.0,
          "gaps": [
            [
              89.06,
              129.06
            ]
          ],
          "strips": [
            [
              0,
              9.5,
              "asphalt",
              2
            ],
            [
              9.5,
              11.5,
              "green"
            ],
            [
              11.5,
              20.5,
              "asphalt",
              3
            ],
            [
              20.5,
              21.5,
              "median"
            ],
            [
              21.5,
              30.5,
              "asphalt",
              3
            ],
            [
              30.5,
              32.5,
              "green"
            ],
            [
              32.5,
              42.0,
              "asphalt",
              2
            ],
            [
              42.0,
              45.0,
              "walk"
            ]
          ]
        },
        {
          "name": "体育路北段",
          "axis": "z",
          "c0": 89.06,
          "dir": 1,
          "from": -1500.0,
          "to": 102.4,
          "width": 40.0,
          "gaps": [
            [
              -111.59,
              -101.59
            ]
          ],
          "strips": [
            [
              0,
              3.0,
              "bike"
            ],
            [
              3.0,
              4.5,
              "green"
            ],
            [
              4.5,
              19.0,
              "asphalt",
              3
            ],
            [
              19.0,
              21.0,
              "green"
            ],
            [
              21.0,
              35.5,
              "asphalt",
              3
            ],
            [
              35.5,
              37.0,
              "green"
            ],
            [
              37.0,
              40.0,
              "bike"
            ],
            [
              40.0,
              43.0,
              "walk"
            ]
          ]
        },
        {
          "name": "体育路南段",
          "axis": "z",
          "c0": 89.06,
          "dir": 1,
          "from": 147.4,
          "to": 1500.0,
          "width": 40.0,
          "strips": [
            [
              0,
              3.0,
              "bike"
            ],
            [
              3.0,
              4.5,
              "green"
            ],
            [
              4.5,
              19.0,
              "asphalt",
              3
            ],
            [
              19.0,
              21.0,
              "green"
            ],
            [
              21.0,
              35.5,
              "asphalt",
              3
            ],
            [
              35.5,
              37.0,
              "green"
            ],
            [
              37.0,
              40.0,
              "bike"
            ],
            [
              40.0,
              43.0,
              "walk"
            ]
          ]
        },
        {
          "name": "北侧支路",
          "axis": "x",
          "c0": -101.59,
          "dir": -1,
          "from": -531.0,
          "to": 89.06,
          "width": 10.0,
          "strips": [
            [
              0,
              10.0,
              "asphalt",
              2
            ],
            [
              10.0,
              13.0,
              "walk"
            ]
          ]
        }
      ],
      "walks": [
        [
          -85.71,
          89.06,
          99.4,
          102.4
        ],
        [
          86.06,
          89.06,
          -101.59,
          99.4
        ],
        [
          -85.71,
          86.06,
          -101.59,
          -98.59
        ],
        [
          -531.0,
          -85.71,
          99.4,
          102.4
        ],
        [
          -531.0,
          -85.71,
          -101.59,
          -98.59
        ]
      ],
      "viaduct": {
        "axis": "x",
        "zc": 123.4,
        "width": 22.0,
        "deckY": 8.5,
        "deckT": 1.4,
        "from": -577.0,
        "to": 491.0,
        "ramp": 120.0,
        "pierEvery": 30.0,
        "pierW": [
          1.6,
          1.0
        ]
      },
      "wall": {
        "x": -85.96,
        "z0": -101.59,
        "z1": 102.4,
        "h": 2.4,
        "t": 0.3
      },
      "residential": [
        [
          -129.71,
          -82.09,
          60,
          13.0,
          36.2
        ],
        [
          -129.71,
          -40.13,
          60,
          13.0,
          34.93
        ],
        [
          -129.71,
          0.81,
          60,
          13.0,
          34.26
        ],
        [
          -129.71,
          41.22,
          60,
          13.0,
          31.22
        ],
        [
          -129.71,
          79.2,
          60,
          13.0,
          35.37
        ],
        [
          -200.71,
          -82.09,
          42,
          13.0,
          18.0
        ],
        [
          -200.71,
          -51.09,
          42,
          13.0,
          20.18
        ],
        [
          -200.71,
          -20.09,
          42,
          13.0,
          18.0
        ],
        [
          -200.71,
          10.91,
          42,
          13.0,
          18.53
        ],
        [
          -200.71,
          41.91,
          42,
          13.0,
          18.0
        ],
        [
          -200.71,
          72.91,
          42,
          13.0,
          22.45
        ],
        [
          -272.71,
          -82.09,
          54,
          13.0,
          31.38
        ],
        [
          -272.71,
          -43.99,
          54,
          13.0,
          31.4
        ],
        [
          -272.71,
          -5.87,
          54,
          13.0,
          34.55
        ],
        [
          -272.71,
          34.77,
          54,
          13.0,
          33.54
        ],
        [
          -272.71,
          74.6,
          54,
          13.0,
          34.33
        ],
        [
          -350.71,
          -82.09,
          54,
          13.0,
          52.24
        ],
        [
          -350.71,
          -27.3,
          54,
          13.0,
          59.31
        ],
        [
          -350.71,
          33.15,
          54,
          13.0,
          57.7
        ],
        [
          -404.71,
          -78.59,
          22,
          20.0,
          18.0
        ],
        [
          -404.71,
          -40.59,
          22,
          20.0,
          19.67
        ],
        [
          -404.71,
          -2.59,
          22,
          20.0,
          18.0
        ],
        [
          -404.71,
          35.41,
          22,
          20.0,
          23.56
        ],
        [
          -404.71,
          74.26,
          22,
          20.0,
          23.59
        ],
        [
          -452.71,
          -82.09,
          42,
          13.0,
          18.0
        ],
        [
          -452.71,
          -51.09,
          42,
          13.0,
          19.43
        ],
        [
          -452.71,
          -20.09,
          42,
          13.0,
          21.62
        ],
        [
          -452.71,
          10.91,
          42,
          13.0,
          18.0
        ],
        [
          -452.71,
          41.91,
          42,
          13.0,
          18.0
        ],
        [
          -452.71,
          72.91,
          42,
          13.0,
          18.0
        ]
      ],
      "park": {
        "name": "学府公园",
        "outline": [
          [
            548.2,
            92.27
          ],
          [
            547.26,
            -59.68
          ],
          [
            501.43,
            -60.15
          ],
          [
            502.38,
            -29.1
          ],
          [
            494.81,
            -1.82
          ],
          [
            492.45,
            15.12
          ],
          [
            483.96,
            31.58
          ],
          [
            481.59,
            56.99
          ],
          [
            481.59,
            91.79
          ],
          [
            162.73,
            92.74
          ],
          [
            141.94,
            88.03
          ],
          [
            136.32,
            71.78
          ],
          [
            137.74,
            26.15
          ],
          [
            171.61,
            26.82
          ],
          [
            171.61,
            17.8
          ],
          [
            171.61,
            6.89
          ],
          [
            138.64,
            5.71
          ],
          [
            142.41,
            -114.24
          ],
          [
            237.84,
            -111.89
          ],
          [
            238.78,
            -199.86
          ],
          [
            307.28,
            -199.39
          ],
          [
            310.31,
            -401.91
          ],
          [
            310.55,
            -450.79
          ],
          [
            310.58,
            -458.11
          ],
          [
            446.99,
            -445.97
          ],
          [
            478.2,
            -411.05
          ],
          [
            507.37,
            -371.08
          ],
          [
            532.44,
            -328.43
          ],
          [
            553.18,
            -283.51
          ],
          [
            569.38,
            -236.75
          ],
          [
            580.87,
            -188.63
          ],
          [
            587.56,
            -139.61
          ],
          [
            589.37,
            -90.16
          ],
          [
            588.73,
            -40.96
          ],
          [
            587.03,
            92.03
          ]
        ],
        "lakes": [
          [
            [
              388.89,
              -367.67
            ],
            [
              400.22,
              -358.74
            ],
            [
              407.78,
              -347.92
            ],
            [
              416.76,
              -336.63
            ],
            [
              428.57,
              -325.34
            ],
            [
              438.96,
              -318.28
            ],
            [
              452.66,
              -311.7
            ],
            [
              463.53,
              -308.88
            ],
            [
              476.28,
              -308.88
            ],
            [
              487.62,
              -314.52
            ],
            [
              497.54,
              -324.4
            ],
            [
              507.46,
              -330.99
            ],
            [
              515.02,
              -338.52
            ],
            [
              523.81,
              -343.12
            ],
            [
              532.44,
              -328.43
            ],
            [
              552.65,
              -284.65
            ],
            [
              551.39,
              -277.36
            ],
            [
              549.98,
              -266.07
            ],
            [
              547.14,
              -253.84
            ],
            [
              548.08,
              -242.09
            ],
            [
              550.92,
              -233.14
            ],
            [
              551.86,
              -225.61
            ],
            [
              551.86,
              -214.33
            ],
            [
              555.64,
              -204.91
            ],
            [
              562.73,
              -194.57
            ],
            [
              569.34,
              -181.39
            ],
            [
              571.7,
              -168.7
            ],
            [
              570.28,
              -159.76
            ],
            [
              565.09,
              -151.29
            ],
            [
              555.64,
              -145.64
            ],
            [
              546.19,
              -142.82
            ],
            [
              540.05,
              -137.17
            ],
            [
              532.5,
              -131.54
            ],
            [
              523.99,
              -119.77
            ],
            [
              514.54,
              -109.43
            ],
            [
              507.46,
              -99.55
            ],
            [
              501.31,
              -86.85
            ],
            [
              496.12,
              -77.9
            ],
            [
              490.45,
              -76.03
            ],
            [
              483.37,
              -78.38
            ],
            [
              474.39,
              -78.38
            ],
            [
              463.53,
              -74.62
            ],
            [
              450.77,
              -72.27
            ],
            [
              440.38,
              -70.38
            ],
            [
              429.98,
              -74.62
            ],
            [
              424.79,
              -82.14
            ],
            [
              423.37,
              -92.49
            ],
            [
              421.48,
              -99.55
            ],
            [
              415.82,
              -109.43
            ],
            [
              408.73,
              -116.01
            ],
            [
              400.7,
              -118.84
            ],
            [
              401.17,
              -125.89
            ],
            [
              386.99,
              -129.65
            ],
            [
              373.77,
              -128.72
            ],
            [
              365.27,
              -128.72
            ],
            [
              355.82,
              -130.59
            ],
            [
              347.79,
              -132.48
            ],
            [
              341.65,
              -132.48
            ],
            [
              335.5,
              -133.41
            ],
            [
              330.78,
              -138.12
            ],
            [
              327.47,
              -141.88
            ],
            [
              327.47,
              -149.41
            ],
            [
              327.95,
              -159.76
            ],
            [
              331.25,
              -168.7
            ],
            [
              334.09,
              -177.17
            ],
            [
              337.4,
              -185.63
            ],
            [
              341.65,
              -191.27
            ],
            [
              344.48,
              -198.33
            ],
            [
              344.48,
              -203.98
            ],
            [
              343.54,
              -213.38
            ],
            [
              341.18,
              -222.79
            ],
            [
              337.4,
              -227.5
            ],
            [
              337.4,
              -235.03
            ],
            [
              339.76,
              -242.55
            ],
            [
              343.06,
              -251.02
            ],
            [
              336.92,
              -252.9
            ],
            [
              347.31,
              -284.42
            ],
            [
              350.15,
              -284.42
            ],
            [
              352.51,
              -292.89
            ],
            [
              352.98,
              -302.29
            ],
            [
              352.98,
              -309.81
            ],
            [
              348.73,
              -318.28
            ],
            [
              345.43,
              -324.4
            ],
            [
              344.48,
              -330.99
            ],
            [
              344.01,
              -343.21
            ],
            [
              343.54,
              -350.75
            ],
            [
              343.06,
              -362.97
            ],
            [
              343.06,
              -368.62
            ],
            [
              350.15,
              -373.32
            ],
            [
              374.24,
              -370.5
            ]
          ],
          [
            [
              330.99,
              6.09
            ],
            [
              330.99,
              10.32
            ],
            [
              375.92,
              10.32
            ],
            [
              375.92,
              4.43
            ],
            [
              390.52,
              4.43
            ],
            [
              390.52,
              21.1
            ],
            [
              375.68,
              21.1
            ],
            [
              375.68,
              16.36
            ],
            [
              330.74,
              16.36
            ],
            [
              330.74,
              20.59
            ],
            [
              316.65,
              20.59
            ],
            [
              316.65,
              6.09
            ]
          ]
        ]
      }
    }
  },
  "plantEnv": null,
  "objectBindings": [
    {
      "nodeName": "10号住院楼",
      "bldgKey": "B10",
      "shortName": "10号住院楼",
      "badge": "9F·B1",
      "floorsLabel": "9 层 · 地下 1 层",
      "heightM": 42.2,
      "usage": "B1 地下冷热源中心机房；屋面 7 台风冷模块机与双扇横流冷却塔；标准住院护理病区",
      "bldgCat": "医疗主楼",
      "isFocus": true,
      "label": "10号住院楼（B1 地下冷热源机房 / 屋面模块机与冷却塔）",
      "action": "scene_jump",
      "entryFloor": "B1",
      "targetDashboardId": "inst-sx5h-basement",
      "loadShare": 0.26,
      "hex": "#4ade80"
    },
    {
      "nodeName": "11号医技楼",
      "bldgKey": "B11",
      "shortName": "11号医技楼",
      "badge": "5F",
      "floorsLabel": "5 层",
      "heightM": 23.6,
      "usage": "检验病理中心、内镜中心与临床医技科室",
      "bldgCat": "门诊医技",
      "label": "11号医技楼",
      "action": "campus_bldg",
      "loadShare": 0.16,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "9号门诊楼",
      "bldgKey": "B9",
      "shortName": "9号门诊楼",
      "badge": "5F",
      "floorsLabel": "5 层",
      "heightM": 24.0,
      "usage": "急诊大厅、综合专家门诊与药房挂号大厅",
      "bldgCat": "门诊医技",
      "label": "9号门诊楼",
      "action": "campus_bldg",
      "loadShare": 0.15,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "6号手术楼",
      "bldgKey": "B6",
      "shortName": "6号手术楼",
      "badge": "6F",
      "floorsLabel": "6 层",
      "heightM": 27.8,
      "usage": "百级/万级洁净层流手术部与重症医学科 ICU",
      "bldgCat": "医疗主楼",
      "label": "6号手术楼",
      "action": "campus_bldg",
      "loadShare": 0.14,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "3号住院楼",
      "bldgKey": "B3",
      "shortName": "3号住院楼",
      "badge": "7F",
      "floorsLabel": "7 层",
      "heightM": 29.4,
      "usage": "内科与外科综合住院病区",
      "bldgCat": "医疗主楼",
      "label": "3号住院楼",
      "action": "campus_bldg",
      "loadShare": 0.11,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "8号放射楼",
      "bldgKey": "B8",
      "shortName": "8号放射楼",
      "badge": "3F",
      "floorsLabel": "3 层",
      "heightM": 14.2,
      "usage": "3.0T 核磁共振 MRI、螺旋 CT 与数字血管造影 DSA（恒温恒湿空调区）",
      "bldgCat": "门诊医技",
      "label": "8号放射楼",
      "action": "campus_bldg",
      "loadShare": 0.06,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "1号康复楼",
      "bldgKey": "B1",
      "shortName": "1号康复楼",
      "badge": "4F",
      "floorsLabel": "4 层",
      "heightM": 17.6,
      "usage": "中医康复理疗中心与体检保健区",
      "bldgCat": "门诊医技",
      "label": "1号康复楼",
      "action": "campus_bldg",
      "loadShare": 0.04,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "2号发热门诊",
      "bldgKey": "B2",
      "shortName": "2号发热门诊",
      "badge": "3F",
      "floorsLabel": "3 层",
      "heightM": 12.8,
      "usage": "负压全新风感染筛查与发热门诊留观楼",
      "bldgCat": "门诊医技",
      "label": "2号发热门诊",
      "action": "campus_bldg",
      "loadShare": 0.03,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "5号PET-CT室",
      "bldgKey": "B5",
      "shortName": "5号PET-CT室",
      "badge": "2F",
      "floorsLabel": "2 层",
      "heightM": 9.6,
      "usage": "核医学分子影像 PET-CT 精密恒温机房",
      "bldgCat": "门诊医技",
      "label": "5号PET-CT室",
      "action": "campus_bldg",
      "loadShare": 0.02,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "2号食堂",
      "bldgKey": "DIN2",
      "shortName": "2号食堂",
      "badge": "3F",
      "floorsLabel": "3 层",
      "heightM": 13.5,
      "usage": "营养膳食中心与职工病患餐厅",
      "bldgCat": "后勤保障",
      "label": "2号食堂",
      "action": "campus_bldg",
      "loadShare": 0.02,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "高压氧舱",
      "bldgKey": "HBO",
      "shortName": "高压氧舱",
      "badge": "2F",
      "floorsLabel": "2 层",
      "heightM": 8.8,
      "usage": "医用多人高压氧治疗舱室",
      "bldgCat": "门诊医技",
      "label": "高压氧舱",
      "action": "campus_bldg",
      "loadShare": 0.01,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "制氧站",
      "bldgKey": "OXY",
      "shortName": "制氧站",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 5.6,
      "usage": "全院医用分子筛中心制氧与负压吸引站",
      "bldgCat": "后勤保障",
      "label": "医用中心制氧站",
      "action": "campus_bldg",
      "loadShare": 0.01,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "污水处理站",
      "bldgKey": "WWT",
      "shortName": "污水处理站",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 5.2,
      "usage": "医疗废水二级生化消毒处理站",
      "bldgCat": "后勤保障",
      "label": "医疗污水处理站",
      "action": "campus_bldg",
      "loadShare": 0.01,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "洗消房（按图）",
      "bldgKey": "DIS",
      "shortName": "医疗洗消中心",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 5.4,
      "usage": "医用织物与周转器具集中洗消房",
      "bldgCat": "后勤保障",
      "label": "医疗洗消中心",
      "action": "campus_bldg",
      "loadShare": 0.008,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "手术楼低层连接体",
      "bldgKey": "CON1",
      "shortName": "手术楼连廊",
      "badge": "2F",
      "floorsLabel": "2 层",
      "heightM": 9.2,
      "usage": "手术医技与住院楼无障碍医疗转运连廊",
      "bldgCat": "连廊门卫",
      "label": "手术楼低层医疗连廊",
      "action": "campus_bldg",
      "loadShare": 0.005,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "食堂1F连接体",
      "bldgKey": "CON2",
      "shortName": "食堂1F连廊",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 4.6,
      "usage": "康复楼与营养食堂一层防风雨连廊",
      "bldgCat": "连廊门卫",
      "label": "康复与食堂1F连廊",
      "action": "campus_bldg",
      "loadShare": 0.005,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "北门卫 · 入口",
      "bldgKey": "GN",
      "shortName": "北门卫·入口",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 4.2,
      "usage": "院区北侧车辆与急救绿色通道入口门卫",
      "bldgCat": "连廊门卫",
      "label": "北门卫 · 院区入口",
      "action": "campus_bldg",
      "loadShare": 0.003,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "南门卫 · 出口",
      "bldgKey": "GS",
      "shortName": "南门卫·出口",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 4.2,
      "usage": "学府街南侧主出口门卫室",
      "bldgCat": "连廊门卫",
      "label": "南门卫 · 院区出口",
      "action": "campus_bldg",
      "loadShare": 0.003,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "警务室",
      "bldgKey": "POL",
      "shortName": "院区警务室",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 4.0,
      "usage": "驻院警务安防联动工作站",
      "bldgCat": "连廊门卫",
      "label": "院区警务工作站",
      "action": "campus_bldg",
      "loadShare": 0.003,
      "hex": "#38bdf8"
    },
    {
      "nodeName": "1号开闭所",
      "bldgKey": "SW1",
      "shortName": "1号开闭所",
      "badge": "1F",
      "floorsLabel": "1 层",
      "heightM": 5.8,
      "usage": "10kV 双路市电进线开闭所与冷热源总计量柜",
      "bldgCat": "后勤保障",
      "label": "1号开闭所总进线计量",
      "action": "role_drawer",
      "hmiRole": "inlet_meter",
      "hmiIndex": 0,
      "hex": "#f59e0b"
    }
  ],
  "equipmentCatalog": []
} as ShowcaseSceneSpec;

export const SX5H_BASEMENT_PLANT_SCENE_SPEC: ShowcaseSceneSpec = {
  "id": "scene-sx5h-basement",
  "kind": "sx5h-basement",
  "name": "医院 · 10号楼地下冷热源机房",
  "modelType": "glb",
  "modelUrl": "/models/sx5h_basement_plant.glb",
  "floorSliceEnabled": false,
  "camera": {
    "position": [
      22.5,
      14.8,
      20.5
    ],
    "target": [
      1.2,
      3.4,
      -2.2
    ],
    "fov": 42.0,
    "space": "model"
  },
  "viewPresets": [
    {
      "id": "overview",
      "label": "总览",
      "pos": [
        22.5,
        14.8,
        20.5
      ],
      "target": [
        1.2,
        3.4,
        -2.2
      ],
      "space": "model"
    },
    {
      "id": "chiller",
      "label": "冷机房",
      "pos": [
        21.0,
        5.5,
        -3.0
      ],
      "target": [
        12.0,
        1.4,
        -10.0
      ],
      "space": "model"
    },
    {
      "id": "pumps",
      "label": "水泵区",
      "pos": [
        19.0,
        4.6,
        1.0
      ],
      "target": [
        10.0,
        0.6,
        -7.5
      ],
      "space": "model"
    },
    {
      "id": "boiler",
      "label": "锅炉区",
      "pos": [
        9.0,
        4.8,
        19.0
      ],
      "target": [
        8.5,
        1.3,
        9.6
      ],
      "space": "model"
    },
    {
      "id": "mezzanine",
      "label": "屋面机组",
      "pos": [
        2.0,
        17.0,
        -6.0
      ],
      "target": [
        -10.5,
        9.0,
        -11.0
      ],
      "space": "model"
    },
    {
      "id": "water",
      "label": "水处理区",
      "pos": [
        23.0,
        6.5,
        15.0
      ],
      "target": [
        14.5,
        1.3,
        6.2
      ],
      "space": "model"
    }
  ],
  "campusEnv": null,
  "plantEnv": {
    "defaultTheme": "industrial-dark",
    "loaderSpec": {
      "style": "plant-snowflake",
      "subtitle": "DIGITAL TWIN · REAL-TIME 3D"
    },
    "equipmentCategories": [
      {
        "id": "all",
        "name": "全部",
        "color": "#94a3b8",
        "icon": "◈"
      },
      {
        "id": "chiller",
        "name": "冷源主机",
        "color": "#22d3ee",
        "icon": "❄"
      },
      {
        "id": "module",
        "name": "模块机组",
        "color": "#38bdf8",
        "icon": "▦"
      },
      {
        "id": "boiler",
        "name": "热源锅炉",
        "color": "#fb923c",
        "icon": "🔥"
      },
      {
        "id": "pump",
        "name": "水泵机组",
        "color": "#a3e635",
        "icon": "⟳"
      },
      {
        "id": "cooling",
        "name": "冷却塔组",
        "color": "#818cf8",
        "icon": "≋"
      },
      {
        "id": "water",
        "name": "水处理",
        "color": "#2dd4bf",
        "icon": "◍"
      },
      {
        "id": "header",
        "name": "分集水器",
        "color": "#f472b6",
        "icon": "≡"
      }
    ],
    "mezzanineDecks": [
      {
        "id": "deck-modules",
        "label": "二层模块机钢结构格栅平台",
        "cx": -10.0,
        "cz": -9.5,
        "w": 10.0,
        "d": 15.0,
        "deckY": 7.93,
        "columnsX": [
          -15.0,
          -11.67,
          -8.33,
          -5.0
        ],
        "columnsZ": [
          -17.0,
          -13.25,
          -9.5,
          -5.75,
          -2.0
        ]
      },
      {
        "id": "deck-towers",
        "label": "二层冷却塔钢结构格栅平台",
        "cx": -8.5,
        "cz": -21.0,
        "w": 7.0,
        "d": 4.0,
        "deckY": 7.93,
        "columnsX": [
          -12.0,
          -8.5,
          -5.0
        ],
        "columnsZ": [
          -23.0,
          -21.0,
          -19.0
        ]
      }
    ],
    "pipeColorRules": [
      {
        "medium": "chilled_return",
        "label": "冷冻水回水管",
        "spec": "12 ℃ · DN350~DN600",
        "hex": "#7CB3DD",
        "prefixes": [
          "L-101",
          "L-102",
          "L-103",
          "L-104",
          "L-105",
          "L-106",
          "L-158",
          "L-159",
          "L-160"
        ]
      },
      {
        "medium": "chilled_supply",
        "label": "冷冻水供水管",
        "spec": "7 ℃ · DN350~DN600",
        "hex": "#3E7CA6",
        "prefixes": [
          "L-107",
          "L-108",
          "L-109",
          "L-110",
          "L-111",
          "L-112",
          "L-113",
          "L-114",
          "L-138",
          "L-140",
          "L-142",
          "L-143",
          "L-144",
          "L-145"
        ]
      },
      {
        "medium": "heating_water",
        "label": "采暖热水供回水管",
        "spec": "70/50 ℃ · DN250~DN400",
        "hex": "#C8312C",
        "prefixes": [
          "L-115",
          "L-116",
          "L-117",
          "L-118",
          "L-119",
          "L-120",
          "L-121",
          "L-122",
          "L-123",
          "L-139"
        ]
      },
      {
        "medium": "cooling_water",
        "label": "冷却水循环管",
        "spec": "32/37 ℃ · DN350~DN500",
        "hex": "#1F9A4C",
        "prefixes": [
          "L-124",
          "L-125",
          "L-126",
          "L-127",
          "L-128",
          "L-129",
          "L-130",
          "L-131",
          "L-141",
          "L-146",
          "L-147",
          "L-148",
          "L-149",
          "L-150",
          "L-151",
          "L-152",
          "L-153",
          "L-154",
          "L-155",
          "L-156",
          "L-157"
        ]
      },
      {
        "medium": "exhaust_aux",
        "label": "锅炉排烟及辅管",
        "spec": "低氮冷凝烟道 · SUS304",
        "hex": "#A4ADB4",
        "prefixes": [
          "L-132",
          "L-133",
          "L-134"
        ]
      },
      {
        "medium": "fuel_oil",
        "label": "燃气及补水辅管",
        "spec": "市政燃气 / 软化补水",
        "hex": "#8A5A2F",
        "prefixes": [
          "L-135",
          "L-136",
          "L-137"
        ]
      }
    ],
    "flowLoops": [
      {
        "id": "loop-chilled",
        "name": "冷冻水一次/二次供回水环路",
        "color": "#3E7CA6",
        "route": "集水器 → 冷冻水泵(1#~3#) → 900RT磁悬浮主机 / 屋面模块机组 → 分水器 → 10号住院楼立管"
      },
      {
        "id": "loop-cooling",
        "name": "冷却水散热循环环路",
        "color": "#1F9A4C",
        "route": "900RT磁悬浮冷凝器 → 冷却塔泵(1#~3#) → 屋面方形横流冷却塔(1#~2#) → 冷凝器回水"
      },
      {
        "id": "loop-heating",
        "name": "冬季采暖与生活热水环路",
        "color": "#C8312C",
        "route": "低氮真空锅炉(1#~2#) / 热泵制热 → 锅炉循环泵(1#~3#) → 板式换热与分集水器 → 病房采暖立管"
      },
      {
        "id": "loop-makeup",
        "name": "全自动软化定压补水与加药环路",
        "color": "#2dd4bf",
        "route": "市政原水 → 全自动软化水设备 → SUS304水箱 → 真空脱气定压补水装置 / 三路靶向加药 → 系统回水母管"
      }
    ],
    "proceduralLayout": {
      "bounds": [
        -14.3,
        0.0,
        -22.17,
        18.65,
        14.09,
        22.23
      ],
      "equipment": [
        [
          "900冷吨",
          "900冷吨离心机",
          "chiller",
          [
            12.13,
            1.34,
            -12.0
          ],
          [
            2.03,
            2.67,
            4.15
          ],
          [
            0.16,
            0.52,
            0.68,
            1.0
          ]
        ],
        [
          "300KW",
          "模块机 1#",
          "module",
          [
            -7.8,
            8.59,
            -3.5
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机2",
          "模块机 2#",
          "module",
          [
            -7.8,
            8.59,
            -6.76
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机3",
          "模块机 3#",
          "module",
          [
            -13.0,
            8.59,
            -3.5
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机4",
          "模块机 4#",
          "module",
          [
            -13.0,
            8.59,
            -6.55
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机5",
          "模块机 5#",
          "module",
          [
            -13.0,
            8.59,
            -9.36
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机6",
          "模块机 6#",
          "module",
          [
            -13.0,
            8.59,
            -12.28
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "模块机7",
          "模块机 7#",
          "module",
          [
            -13.0,
            8.59,
            -15.0
          ],
          [
            2.6,
            1.18,
            1.19
          ],
          [
            0.22,
            0.58,
            0.78,
            1.0
          ]
        ],
        [
          "低氮真空锅炉",
          "真空锅炉 1#",
          "boiler",
          [
            3.21,
            1.05,
            9.88
          ],
          [
            5.5,
            2.1,
            2.2
          ],
          [
            0.76,
            0.36,
            0.16,
            1.0
          ]
        ],
        [
          "低氮真空锅炉_2",
          "真空锅炉 2#",
          "boiler",
          [
            13.29,
            1.05,
            9.88
          ],
          [
            5.5,
            2.1,
            2.2
          ],
          [
            0.76,
            0.36,
            0.16,
            1.0
          ]
        ],
        [
          "冷冻水泵",
          "冷冻水泵 1#",
          "pump",
          [
            15.0,
            0.32,
            -5.28
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷冻水泵_2",
          "冷冻水泵 2#",
          "pump",
          [
            13.59,
            0.32,
            -5.28
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷冻水泵_3",
          "冷冻水泵 3#",
          "pump",
          [
            12.13,
            0.32,
            -5.28
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷却塔泵",
          "冷却水泵 1#",
          "pump",
          [
            9.47,
            0.32,
            -12.0
          ],
          [
            1.3,
            0.65,
            0.55
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷却塔泵_2",
          "冷却水泵 2#",
          "pump",
          [
            9.47,
            0.32,
            -10.55
          ],
          [
            1.3,
            0.65,
            0.55
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷却塔泵_3",
          "冷却水泵 3#",
          "pump",
          [
            9.47,
            0.32,
            -9.0
          ],
          [
            1.3,
            0.65,
            0.55
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "模块机泵",
          "模块机泵 1#",
          "pump",
          [
            3.45,
            0.32,
            -5.65
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "模块机泵_2",
          "模块机泵 2#",
          "pump",
          [
            1.27,
            0.32,
            -5.65
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "模块机泵_3",
          "模块机泵 3#",
          "pump",
          [
            -0.72,
            0.32,
            -5.65
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "锅炉泵",
          "锅炉泵 1#",
          "pump",
          [
            -1.0,
            0.32,
            -2.08
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "锅炉泵_2",
          "锅炉泵 2#",
          "pump",
          [
            0.78,
            0.32,
            -2.08
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "锅炉泵_3",
          "锅炉泵 3#",
          "pump",
          [
            2.52,
            0.32,
            -2.08
          ],
          [
            0.55,
            0.65,
            1.3
          ],
          [
            0.2,
            0.62,
            0.36,
            1.0
          ]
        ],
        [
          "冷却塔",
          "冷却塔 1#",
          "cooling",
          [
            -9.7,
            9.47,
            -21.0
          ],
          [
            3.15,
            2.93,
            2.33
          ],
          [
            0.32,
            0.46,
            0.76,
            1.0
          ]
        ],
        [
          "冷却塔_2",
          "冷却塔 2#",
          "cooling",
          [
            -7.69,
            9.47,
            -21.0
          ],
          [
            3.15,
            2.93,
            2.33
          ],
          [
            0.32,
            0.46,
            0.76,
            1.0
          ]
        ],
        [
          "软化水设备",
          "软化水设备",
          "water",
          [
            18.0,
            0.94,
            6.2
          ],
          [
            1.3,
            1.88,
            2.4
          ],
          [
            0.22,
            0.64,
            0.6,
            1.0
          ]
        ],
        [
          "定压补水装置",
          "定压补水",
          "water",
          [
            10.31,
            1.32,
            6.18
          ],
          [
            4.19,
            2.65,
            2.37
          ],
          [
            0.22,
            0.64,
            0.6,
            1.0
          ]
        ],
        [
          "不锈钢水箱",
          "不锈钢水箱",
          "water",
          [
            14.43,
            1.38,
            6.13
          ],
          [
            2.23,
            2.75,
            2.83
          ],
          [
            0.64,
            0.7,
            0.76,
            1.0
          ]
        ],
        [
          "锅炉加药",
          "锅炉加药",
          "water",
          [
            7.0,
            0.72,
            1.0
          ],
          [
            2.0,
            1.45,
            1.09
          ],
          [
            0.28,
            0.56,
            0.64,
            1.0
          ]
        ],
        [
          "磁悬浮加药",
          "磁悬浮加药",
          "water",
          [
            7.0,
            0.72,
            3.37
          ],
          [
            2.0,
            1.45,
            1.09
          ],
          [
            0.28,
            0.56,
            0.64,
            1.0
          ]
        ],
        [
          "模块机加药",
          "模块机加药",
          "water",
          [
            7.0,
            0.72,
            5.64
          ],
          [
            2.0,
            1.45,
            1.09
          ],
          [
            0.28,
            0.56,
            0.64,
            1.0
          ]
        ],
        [
          "集水器",
          "集水器",
          "header",
          [
            -0.26,
            0.67,
            7.19
          ],
          [
            3.62,
            1.35,
            0.71
          ],
          [
            0.46,
            0.52,
            0.6,
            1.0
          ]
        ],
        [
          "分水器",
          "分水器",
          "header",
          [
            -2.42,
            0.67,
            4.0
          ],
          [
            0.71,
            1.35,
            3.62
          ],
          [
            0.46,
            0.52,
            0.6,
            1.0
          ]
        ]
      ],
      "pipes": [
        [
          "L-108-1",
          "#3E7CA6",
          "chilled_supply",
          [
            [
              12.1,
              2.2,
              -10.0
            ],
            [
              12.1,
              2.2,
              4.0
            ],
            [
              -2.4,
              2.2,
              4.0
            ]
          ]
        ],
        [
          "L-101-1",
          "#7CB3DD",
          "chilled_return",
          [
            [
              -0.2,
              2.5,
              7.2
            ],
            [
              13.5,
              2.5,
              7.2
            ],
            [
              13.5,
              2.5,
              -5.3
            ],
            [
              12.1,
              2.5,
              -10.0
            ]
          ]
        ],
        [
          "L-115-1",
          "#C8312C",
          "heating_water",
          [
            [
              3.2,
              2.4,
              9.8
            ],
            [
              -2.4,
              2.4,
              9.8
            ],
            [
              -2.4,
              2.4,
              4.5
            ]
          ]
        ],
        [
          "L-124-1",
          "#1F9A4C",
          "cooling_water",
          [
            [
              11.2,
              2.8,
              -12.0
            ],
            [
              9.5,
              2.8,
              -12.0
            ],
            [
              -8.6,
              9.2,
              -21.0
            ]
          ]
        ]
      ]
    }
  },
  "objectBindings": [
    {
      "nodeName": "900冷吨",
      "deviceId": "dev-sx5h-mag-001",
      "shortName": "900RT 磁悬浮主机",
      "category": "chiller",
      "modelSpec": "900冷吨 · 磁悬浮变频双机头",
      "label": "磁悬浮变频离心式冷水机组",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 0,
      "hex": "#22d3ee",
      "techSpec": {
        "category": "chiller",
        "categoryName": "冷源主机",
        "categoryColor": "#22d3ee",
        "categoryIcon": "❄",
        "shortName": "900RT 磁悬浮主机",
        "modelSpec": "900冷吨 · 磁悬浮变频双机头",
        "desc": "承担医院夏季基荷供冷主力，无油磁悬浮轴承 + 变频双级压缩，部分负荷 IPLV 达 9.80，杜绝油路衰减。",
        "params": [
          [
            "额定制冷量",
            "900 RT (≈3164 kW)"
          ],
          [
            "冷冻水进/出水",
            "12 / 7 ℃ · 545 m³/h"
          ],
          [
            "冷却水进/出水",
            "32 / 37 ℃ · 660 m³/h"
          ],
          [
            "满载性能系数 COP",
            "6.30 W/W"
          ],
          [
            "综合部分负荷 IPLV",
            "9.80 W/W"
          ],
          [
            "压缩机形式",
            "磁悬浮无油离心 · 双机头"
          ],
          [
            "负荷调节范围",
            "25 ~ 100 % 无级变频"
          ],
          [
            "环保冷媒 / 噪声",
            "R134a / ≤78 dB(A)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "负荷率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "冷冻出水",
            "unit": "℃",
            "max": 20
          },
          {
            "key": "water_in_temp",
            "label": "冷冻回水",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "power_total",
            "label": "实时功率",
            "unit": "kW",
            "max": 600
          },
          {
            "key": "cop",
            "label": "实时 COP",
            "unit": "",
            "max": 10
          }
        ]
      }
    },
    {
      "nodeName": "300KW",
      "deviceId": "dev-sx5h-mod-001",
      "shortName": "模块机 1#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 1#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 1,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 1#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（1# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机2",
      "deviceId": "dev-sx5h-mod-002",
      "shortName": "模块机 2#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 2#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 2,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 2#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（2# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机3",
      "deviceId": "dev-sx5h-mod-003",
      "shortName": "模块机 3#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 3#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 3,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 3#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（3# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机4",
      "deviceId": "dev-sx5h-mod-004",
      "shortName": "模块机 4#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 4#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 4,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 4#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（4# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机5",
      "deviceId": "dev-sx5h-mod-005",
      "shortName": "模块机 5#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 5#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 5,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 5#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（5# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机6",
      "deviceId": "dev-sx5h-mod-006",
      "shortName": "模块机 6#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 6#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 6,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 6#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（6# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "模块机7",
      "deviceId": "dev-sx5h-mod-007",
      "shortName": "模块机 7#",
      "category": "module",
      "modelSpec": "300kW · 低温强热风冷模块",
      "label": "风冷涡旋热泵模块机 7#",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 7,
      "hex": "#38bdf8",
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 7#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（7# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "nodeName": "低氮真空锅炉",
      "deviceId": "dev-sx5h-boiler-001",
      "shortName": "低氮锅炉 1#",
      "category": "boiler",
      "modelSpec": "2.1 MW · 超低氮真空相变",
      "label": "1# 全预混低氮真空热水锅炉",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 8,
      "hex": "#fb923c",
      "techSpec": {
        "category": "boiler",
        "categoryName": "热源锅炉",
        "categoryColor": "#fb923c",
        "categoryIcon": "🔥",
        "shortName": "低氮锅炉 1#",
        "modelSpec": "2.1 MW · 超低氮真空相变",
        "desc": "负压真空腔体相变换热，本体绝无正压爆炸隐患，全预混表面燃烧技术满足太原市区 NOx ≤30 mg/m³ 严苛环保标准。",
        "params": [
          [
            "额定产热量",
            "2.1 MW (180×10⁴ kcal/h)"
          ],
          [
            "采暖供 / 回水温度",
            "70 / 50 ℃"
          ],
          [
            "额定循环流量",
            "90 m³/h"
          ],
          [
            "设计热效率",
            "≥ 94.5 % (冷凝回收)"
          ],
          [
            "氮氧化物排放",
            "NOx ≤ 30 mg/m³"
          ],
          [
            "腔体工作压力",
            "-0.02 ~ -0.08 MPa (负压真空)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "燃烧负荷",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "热水出水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "water_in_temp",
            "label": "热水回水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "power_total",
            "label": "辅机折算功率",
            "unit": "kW",
            "max": 650
          }
        ]
      }
    },
    {
      "nodeName": "低氮真空锅炉_2",
      "deviceId": "dev-sx5h-boiler-002",
      "shortName": "低氮锅炉 2#",
      "category": "boiler",
      "modelSpec": "2.1 MW · 超低氮真空相变",
      "label": "2# 全预混低氮真空热水锅炉",
      "action": "role_drawer",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 9,
      "hex": "#fb923c",
      "techSpec": {
        "category": "boiler",
        "categoryName": "热源锅炉",
        "categoryColor": "#fb923c",
        "categoryIcon": "🔥",
        "shortName": "低氮锅炉 2#",
        "modelSpec": "2.1 MW · 超低氮真空相变",
        "desc": "负压真空腔体相变换热，本体绝无正压爆炸隐患，全预混表面燃烧技术满足太原市区 NOx ≤30 mg/m³ 严苛环保标准。",
        "params": [
          [
            "额定产热量",
            "2.1 MW (180×10⁴ kcal/h)"
          ],
          [
            "采暖供 / 回水温度",
            "70 / 50 ℃"
          ],
          [
            "额定循环流量",
            "90 m³/h"
          ],
          [
            "设计热效率",
            "≥ 94.5 % (冷凝回收)"
          ],
          [
            "氮氧化物排放",
            "NOx ≤ 30 mg/m³"
          ],
          [
            "腔体工作压力",
            "-0.02 ~ -0.08 MPa (负压真空)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "燃烧负荷",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "热水出水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "water_in_temp",
            "label": "热水回水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "power_total",
            "label": "辅机折算功率",
            "unit": "kW",
            "max": 650
          }
        ]
      }
    },
    {
      "nodeName": "冷冻水泵",
      "deviceId": "dev-sx5h-chwp-001",
      "shortName": "冷冻水泵 1#",
      "category": "pump",
      "modelSpec": "560m³/h · H=32m · 75kW",
      "label": "冷冻水泵 1#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 0,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 1#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷冻水泵_2",
      "deviceId": "dev-sx5h-chwp-002",
      "shortName": "冷冻水泵 2#",
      "category": "pump",
      "modelSpec": "560m³/h · H=32m · 75kW",
      "label": "冷冻水泵 2#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 1,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 2#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷冻水泵_3",
      "deviceId": "dev-sx5h-chwp-003",
      "shortName": "冷冻水泵 3#",
      "category": "pump",
      "modelSpec": "560m³/h · H=32m · 75kW",
      "label": "冷冻水泵 3#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 2,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 3#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷却塔泵",
      "deviceId": "dev-sx5h-cwp-001",
      "shortName": "冷却水泵 1#",
      "category": "pump",
      "modelSpec": "680m³/h · H=28m · 75kW",
      "label": "冷却水泵 1#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 3,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 1#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷却塔泵_2",
      "deviceId": "dev-sx5h-cwp-002",
      "shortName": "冷却水泵 2#",
      "category": "pump",
      "modelSpec": "680m³/h · H=28m · 75kW",
      "label": "冷却水泵 2#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 4,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 2#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷却塔泵_3",
      "deviceId": "dev-sx5h-cwp-003",
      "shortName": "冷却水泵 3#",
      "category": "pump",
      "modelSpec": "680m³/h · H=28m · 75kW",
      "label": "冷却水泵 3#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 5,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 3#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "模块机泵",
      "deviceId": "dev-sx5h-mpp-001",
      "shortName": "模块机泵 1#",
      "category": "pump",
      "modelSpec": "180m³/h · H=24m · 18.5kW",
      "label": "模块机泵 1#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 6,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 1#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "模块机泵_2",
      "deviceId": "dev-sx5h-mpp-002",
      "shortName": "模块机泵 2#",
      "category": "pump",
      "modelSpec": "180m³/h · H=24m · 18.5kW",
      "label": "模块机泵 2#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 7,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 2#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "模块机泵_3",
      "deviceId": "dev-sx5h-mpp-003",
      "shortName": "模块机泵 3#",
      "category": "pump",
      "modelSpec": "180m³/h · H=24m · 18.5kW",
      "label": "模块机泵 3#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 8,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 3#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "锅炉泵",
      "deviceId": "dev-sx5h-bp-001",
      "shortName": "锅炉循环泵 1#",
      "category": "pump",
      "modelSpec": "200m³/h · H=26m · 22kW",
      "label": "锅炉循环泵 1#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 9,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 1#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "锅炉泵_2",
      "deviceId": "dev-sx5h-bp-002",
      "shortName": "锅炉循环泵 2#",
      "category": "pump",
      "modelSpec": "200m³/h · H=26m · 22kW",
      "label": "锅炉循环泵 2#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 10,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 2#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "锅炉泵_3",
      "deviceId": "dev-sx5h-bp-003",
      "shortName": "锅炉循环泵 3#",
      "category": "pump",
      "modelSpec": "200m³/h · H=26m · 22kW",
      "label": "锅炉循环泵 3#",
      "action": "role_drawer",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 11,
      "hex": "#a3e635",
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 3#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "nodeName": "冷却塔",
      "deviceId": "dev-sx5h-ct-001",
      "shortName": "冷却塔 1#",
      "category": "cooling",
      "modelSpec": "700m³/h · 超低噪横流式",
      "label": "方形横流超低噪冷却塔 1#",
      "action": "role_drawer",
      "hmiRole": "terminal_fans",
      "hmiIndex": 0,
      "hex": "#818cf8",
      "techSpec": {
        "category": "cooling",
        "categoryName": "冷却塔组",
        "categoryColor": "#818cf8",
        "categoryIcon": "≋",
        "shortName": "冷却塔 1#",
        "modelSpec": "700m³/h · 超低噪横流式",
        "desc": "服务于 900RT 磁悬浮离心机水冷散热，配备 Φ2.4m 大弦长铝合金宽叶变频风机与收水器，照顾住院病房夜间静音要求。",
        "params": [
          [
            "额定冷却水量",
            "700 m³/h"
          ],
          [
            "进 / 出塔水温",
            "37 / 32 ℃ (湿球 28 ℃)"
          ],
          [
            "设计逼近度",
            "4.0 ℃"
          ],
          [
            "风机叶轮直径",
            "Φ 2400 mm"
          ],
          [
            "风机电机功率",
            "11.0 kW 变频直驱"
          ],
          [
            "飘水损失率",
            "≤ 0.001 %"
          ]
        ],
        "metricDefs": [
          {
            "key": "fan_freq_hz",
            "label": "风机频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "ess_power_kw",
            "label": "风机功率",
            "unit": "kW",
            "max": 15
          },
          {
            "key": "water_in_temp",
            "label": "进塔水温",
            "unit": "℃",
            "max": 45
          },
          {
            "key": "water_out_temp",
            "label": "出塔水温",
            "unit": "℃",
            "max": 40
          }
        ]
      }
    },
    {
      "nodeName": "冷却塔_2",
      "deviceId": "dev-sx5h-ct-002",
      "shortName": "冷却塔 2#",
      "category": "cooling",
      "modelSpec": "700m³/h · 超低噪横流式",
      "label": "方形横流超低噪冷却塔 2#",
      "action": "role_drawer",
      "hmiRole": "terminal_fans",
      "hmiIndex": 1,
      "hex": "#818cf8",
      "techSpec": {
        "category": "cooling",
        "categoryName": "冷却塔组",
        "categoryColor": "#818cf8",
        "categoryIcon": "≋",
        "shortName": "冷却塔 2#",
        "modelSpec": "700m³/h · 超低噪横流式",
        "desc": "服务于 900RT 磁悬浮离心机水冷散热，配备 Φ2.4m 大弦长铝合金宽叶变频风机与收水器，照顾住院病房夜间静音要求。",
        "params": [
          [
            "额定冷却水量",
            "700 m³/h"
          ],
          [
            "进 / 出塔水温",
            "37 / 32 ℃ (湿球 28 ℃)"
          ],
          [
            "设计逼近度",
            "4.0 ℃"
          ],
          [
            "风机叶轮直径",
            "Φ 2400 mm"
          ],
          [
            "风机电机功率",
            "11.0 kW 变频直驱"
          ],
          [
            "飘水损失率",
            "≤ 0.001 %"
          ]
        ],
        "metricDefs": [
          {
            "key": "fan_freq_hz",
            "label": "风机频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "ess_power_kw",
            "label": "风机功率",
            "unit": "kW",
            "max": 15
          },
          {
            "key": "water_in_temp",
            "label": "进塔水温",
            "unit": "℃",
            "max": 45
          },
          {
            "key": "water_out_temp",
            "label": "出塔水温",
            "unit": "℃",
            "max": 40
          }
        ]
      }
    },
    {
      "nodeName": "软化水设备",
      "deviceId": "dev-sx5h-wt-softener",
      "shortName": "软化水装置",
      "category": "water",
      "modelSpec": "15m³/h · 双罐流量再生",
      "label": "全自动双罐软化水设备",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 0,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "软化水装置",
        "modelSpec": "15m³/h · 双罐流量再生",
        "desc": "采用强酸性钠离子交换树脂双罐一用一备自动切换再生，从源头杜绝真空锅炉与板式换热器结垢。",
        "params": [
          [
            "额定产水量",
            "15 m³/h"
          ],
          [
            "树脂罐规格",
            "Φ1000 × 1800 mm × 2"
          ],
          [
            "出水残余硬度",
            "≤ 0.03 mmol/L"
          ],
          [
            "工作压力",
            "0.20 ~ 0.50 MPa"
          ]
        ],
        "metricDefs": [
          {
            "key": "water_hardness_mmol",
            "label": "出水硬度",
            "unit": "mmol/L",
            "max": 0.1
          },
          {
            "key": "vessel_pressure_mpa",
            "label": "供水压力",
            "unit": "MPa",
            "max": 0.6
          }
        ]
      }
    },
    {
      "nodeName": "定压补水装置",
      "deviceId": "dev-sx5h-wt-vessel",
      "shortName": "定压补水机组",
      "category": "water",
      "modelSpec": "1000L · 0.35MPa 恒压脱气",
      "label": "真空脱气变频定压补水装置",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 1,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "定压补水机组",
        "modelSpec": "1000L · 0.35MPa 恒压脱气",
        "desc": "维持 10 号住院楼 42.2m 水系统静压稳定在 0.35 MPa，并持续析出循环水游离氧防止管网气阻氧蚀。",
        "params": [
          [
            "隔膜气压罐容积",
            "1000 L"
          ],
          [
            "定压整定值",
            "0.35 MPa"
          ],
          [
            "额定补水流量",
            "12 m³/h · 扬程 50 m"
          ],
          [
            "补水泵功率",
            "2 × 4.0 kW"
          ]
        ],
        "metricDefs": [
          {
            "key": "vessel_pressure_mpa",
            "label": "系统定压",
            "unit": "MPa",
            "max": 0.6
          },
          {
            "key": "tank_level_pct",
            "label": "缓冲容量",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "nodeName": "不锈钢水箱",
      "deviceId": "dev-sx5h-wt-tank",
      "shortName": "不锈钢软水箱",
      "category": "water",
      "modelSpec": "10m³ · SUS304 模压拼装",
      "label": "SUS304 食品级不锈钢软水箱",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 2,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "不锈钢软水箱",
        "modelSpec": "10m³ · SUS304 模压拼装",
        "desc": "储存合格除盐软化水，配备超声波液位变送器与高低液位浮球双重联锁保护。",
        "params": [
          [
            "有效容积",
            "10.0 m³"
          ],
          [
            "箱体材质",
            "食品级 SUS304 不锈钢"
          ],
          [
            "外形尺寸",
            "2200 × 2800 × 2750 mm"
          ],
          [
            "液位低限联锁",
            "≤ 20 % 停补水泵"
          ]
        ],
        "metricDefs": [
          {
            "key": "tank_level_pct",
            "label": "水箱液位",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_hardness_mmol",
            "label": "储水硬度",
            "unit": "mmol/L",
            "max": 0.1
          }
        ]
      }
    },
    {
      "nodeName": "锅炉加药",
      "deviceId": "dev-sx5h-wt-bdose",
      "shortName": "锅炉加药装置",
      "category": "water",
      "modelSpec": "2×100L · 计量泵自动投加",
      "label": "锅炉系统自动阻垢缓蚀加药装置",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 3,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "锅炉加药装置",
        "modelSpec": "2×100L · 计量泵自动投加",
        "desc": "针对采暖热水闭式环路自动维持弱碱性 pH 与除氧剂浓度，延长真空锅炉换热管束寿命。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L (PE 耐腐)"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h 无级调节"
          ],
          [
            "最高投加背压",
            "1.0 MPa"
          ],
          [
            "联锁信号",
            "与锅炉循环泵同步投切"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "nodeName": "磁悬浮加药",
      "deviceId": "dev-sx5h-wt-mdose",
      "shortName": "磁悬浮加药",
      "category": "water",
      "modelSpec": "2×100L · ORP/电导率联锁",
      "label": "磁悬浮冷机水系统水质稳定加药装置",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 4,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "磁悬浮加药",
        "modelSpec": "2×100L · ORP/电导率联锁",
        "desc": "在线监测冷却/冷冻水质电导率自动投加杀菌灭藻剂与铜管缓蚀剂，确保磁悬浮冷凝器零生物粘泥附着。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h"
          ],
          [
            "电导率排污上限",
            "≤ 1800 μS/cm"
          ],
          [
            "药剂类型",
            "有机膦阻垢剂 + 非氧化杀菌剂"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "nodeName": "模块机加药",
      "deviceId": "dev-sx5h-wt-pdose",
      "shortName": "模块机加药",
      "category": "water",
      "modelSpec": "2×100L · 防冻缓蚀投加",
      "label": "屋面模块机乙二醇防冻缓蚀加药装置",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 5,
      "hex": "#2dd4bf",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "模块机加药",
        "modelSpec": "2×100L · 防冻缓蚀投加",
        "desc": "定期补充乙二醇水系统专用钼酸盐复合缓蚀剂，防止乙二醇酸化腐蚀屋面模块机钎焊板式换热器。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h"
          ],
          [
            "防冻液冰点控制",
            "-12 ℃ (25% 乙二醇)"
          ],
          [
            "pH 控制区间",
            "8.0 ~ 9.5"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "nodeName": "集水器",
      "deviceId": "dev-sx5h-hdr-collector",
      "shortName": "DN600 总集水器",
      "category": "header",
      "modelSpec": "DN600 · L=3600mm · 1.0MPa",
      "label": "DN600 地下机房总回水集水器",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 6,
      "hex": "#f472b6",
      "techSpec": {
        "category": "header",
        "categoryName": "分集水器",
        "categoryColor": "#f472b6",
        "categoryIcon": "≡",
        "shortName": "DN600 总集水器",
        "modelSpec": "DN600 · L=3600mm · 1.0MPa",
        "desc": "汇集 10 号住院楼、门诊楼、手术医技楼各分区空调回水，配备远传温度压力变送器与底部定期排污阀。",
        "params": [
          [
            "筒体公称直径",
            "DN600 (无缝钢管)"
          ],
          [
            "筒体总长",
            "3600 mm"
          ],
          [
            "设计承压等级",
            "PN 1.0 MPa"
          ],
          [
            "接管回路数",
            "6 路分区回水 + 平衡旁通"
          ],
          [
            "保温结构",
            "50 mm 橡塑绝热 + 铝皮护壳"
          ]
        ],
        "metricDefs": [
          {
            "key": "header_temp_c",
            "label": "母管水温",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "header_pressure_mpa",
            "label": "母管压力",
            "unit": "MPa",
            "max": 1.0
          }
        ]
      }
    },
    {
      "nodeName": "分水器",
      "deviceId": "dev-sx5h-hdr-distributor",
      "shortName": "DN600 总分水器",
      "category": "header",
      "modelSpec": "DN600 · L=3600mm · 1.0MPa",
      "label": "DN600 地下机房总供水分水器",
      "action": "role_drawer",
      "hmiRole": "plc_controllers",
      "hmiIndex": 7,
      "hex": "#f472b6",
      "techSpec": {
        "category": "header",
        "categoryName": "分集水器",
        "categoryColor": "#f472b6",
        "categoryIcon": "≡",
        "shortName": "DN600 总分水器",
        "modelSpec": "DN600 · L=3600mm · 1.0MPa",
        "desc": "将冷热源产出的 7℃ 冷冻水或采暖热水按病房、手术洁净区、门诊医技区独立计量回路精准分配。",
        "params": [
          [
            "筒体公称直径",
            "DN600 (无缝钢管)"
          ],
          [
            "筒体总长",
            "3600 mm"
          ],
          [
            "设计承压等级",
            "PN 1.0 MPa"
          ],
          [
            "接管回路数",
            "6 路独立电动调节供水支路"
          ],
          [
            "压差旁通整定",
            "ΔP = 0.12 MPa 自动泄压"
          ]
        ],
        "metricDefs": [
          {
            "key": "header_temp_c",
            "label": "母管水温",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "header_pressure_mpa",
            "label": "母管压力",
            "unit": "MPa",
            "max": 1.0
          }
        ]
      }
    },
    {
      "nodeName": "住院楼",
      "shortName": "返回全院区",
      "label": "10号住院楼供回水总立管（点击返回全院区总览）",
      "action": "scene_jump",
      "targetDashboardId": "inst-sx5h-hospital",
      "hex": "#4ade80",
      "category": "module",
      "modelSpec": "",
      "techSpec": null
    }
  ],
  "equipmentCatalog": [
    {
      "id": "dev-sx5h-mag-001",
      "nodeName": "900冷吨",
      "name": "磁悬浮变频离心式冷水机组",
      "shortName": "900RT 磁悬浮主机",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 3164.0,
      "techSpec": {
        "category": "chiller",
        "categoryName": "冷源主机",
        "categoryColor": "#22d3ee",
        "categoryIcon": "❄",
        "shortName": "900RT 磁悬浮主机",
        "modelSpec": "900冷吨 · 磁悬浮变频双机头",
        "desc": "承担医院夏季基荷供冷主力，无油磁悬浮轴承 + 变频双级压缩，部分负荷 IPLV 达 9.80，杜绝油路衰减。",
        "params": [
          [
            "额定制冷量",
            "900 RT (≈3164 kW)"
          ],
          [
            "冷冻水进/出水",
            "12 / 7 ℃ · 545 m³/h"
          ],
          [
            "冷却水进/出水",
            "32 / 37 ℃ · 660 m³/h"
          ],
          [
            "满载性能系数 COP",
            "6.30 W/W"
          ],
          [
            "综合部分负荷 IPLV",
            "9.80 W/W"
          ],
          [
            "压缩机形式",
            "磁悬浮无油离心 · 双机头"
          ],
          [
            "负荷调节范围",
            "25 ~ 100 % 无级变频"
          ],
          [
            "环保冷媒 / 噪声",
            "R134a / ≤78 dB(A)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "负荷率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "冷冻出水",
            "unit": "℃",
            "max": 20
          },
          {
            "key": "water_in_temp",
            "label": "冷冻回水",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "power_total",
            "label": "实时功率",
            "unit": "kW",
            "max": 600
          },
          {
            "key": "cop",
            "label": "实时 COP",
            "unit": "",
            "max": 10
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-001",
      "nodeName": "300KW",
      "name": "风冷涡旋热泵模块机 1#",
      "shortName": "模块机 1#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 1#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（1# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-002",
      "nodeName": "模块机2",
      "name": "风冷涡旋热泵模块机 2#",
      "shortName": "模块机 2#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 2#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（2# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-003",
      "nodeName": "模块机3",
      "name": "风冷涡旋热泵模块机 3#",
      "shortName": "模块机 3#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 3#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（3# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-004",
      "nodeName": "模块机4",
      "name": "风冷涡旋热泵模块机 4#",
      "shortName": "模块机 4#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 4#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（4# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-005",
      "nodeName": "模块机5",
      "name": "风冷涡旋热泵模块机 5#",
      "shortName": "模块机 5#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "standby",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 5#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（5# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-006",
      "nodeName": "模块机6",
      "name": "风冷涡旋热泵模块机 6#",
      "shortName": "模块机 6#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 6#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（6# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mod-007",
      "nodeName": "模块机7",
      "name": "风冷涡旋热泵模块机 7#",
      "shortName": "模块机 7#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "idle",
      "ratedCoolingKw": 300.0,
      "techSpec": {
        "category": "module",
        "categoryName": "模块机组",
        "categoryColor": "#38bdf8",
        "categoryIcon": "▦",
        "shortName": "模块机 7#",
        "modelSpec": "300kW · 低温强热风冷模块",
        "desc": "布置于 10 号住院楼屋面钢结构平台（7# 机位），承担过渡季调峰与冬季低温空气源热泵采暖。",
        "params": [
          [
            "额定制冷 / 制热量",
            "300 kW / 320 kW"
          ],
          [
            "额定输入电功率",
            "96.0 kW"
          ],
          [
            "额定循环水流量",
            "52.0 m³/h"
          ],
          [
            "风机配置",
            "顶出风低噪轴流风机 × 3"
          ],
          [
            "水侧换热器压降",
            "45 ~ 75 kPa"
          ],
          [
            "防冻乙二醇浓度",
            "25 % (冰点 -12 ℃)"
          ],
          [
            "环境运行包络",
            "-20 ~ +46 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载率",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "出水温度",
            "unit": "℃",
            "max": 25
          },
          {
            "key": "water_delta_t_c",
            "label": "换热温差 ΔT",
            "unit": "℃",
            "max": 10
          },
          {
            "key": "power_total",
            "label": "输入功率",
            "unit": "kW",
            "max": 120
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-boiler-001",
      "nodeName": "低氮真空锅炉",
      "name": "1# 全预混低氮真空热水锅炉",
      "shortName": "低氮锅炉 1#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "running",
      "ratedCoolingKw": 2100.0,
      "techSpec": {
        "category": "boiler",
        "categoryName": "热源锅炉",
        "categoryColor": "#fb923c",
        "categoryIcon": "🔥",
        "shortName": "低氮锅炉 1#",
        "modelSpec": "2.1 MW · 超低氮真空相变",
        "desc": "负压真空腔体相变换热，本体绝无正压爆炸隐患，全预混表面燃烧技术满足太原市区 NOx ≤30 mg/m³ 严苛环保标准。",
        "params": [
          [
            "额定产热量",
            "2.1 MW (180×10⁴ kcal/h)"
          ],
          [
            "采暖供 / 回水温度",
            "70 / 50 ℃"
          ],
          [
            "额定循环流量",
            "90 m³/h"
          ],
          [
            "设计热效率",
            "≥ 94.5 % (冷凝回收)"
          ],
          [
            "氮氧化物排放",
            "NOx ≤ 30 mg/m³"
          ],
          [
            "腔体工作压力",
            "-0.02 ~ -0.08 MPa (负压真空)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "燃烧负荷",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "热水出水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "water_in_temp",
            "label": "热水回水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "power_total",
            "label": "辅机折算功率",
            "unit": "kW",
            "max": 650
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-boiler-002",
      "nodeName": "低氮真空锅炉_2",
      "name": "2# 全预混低氮真空热水锅炉",
      "shortName": "低氮锅炉 2#",
      "profileId": "dp-chiller",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "initialStatus": "standby",
      "ratedCoolingKw": 2100.0,
      "techSpec": {
        "category": "boiler",
        "categoryName": "热源锅炉",
        "categoryColor": "#fb923c",
        "categoryIcon": "🔥",
        "shortName": "低氮锅炉 2#",
        "modelSpec": "2.1 MW · 超低氮真空相变",
        "desc": "负压真空腔体相变换热，本体绝无正压爆炸隐患，全预混表面燃烧技术满足太原市区 NOx ≤30 mg/m³ 严苛环保标准。",
        "params": [
          [
            "额定产热量",
            "2.1 MW (180×10⁴ kcal/h)"
          ],
          [
            "采暖供 / 回水温度",
            "70 / 50 ℃"
          ],
          [
            "额定循环流量",
            "90 m³/h"
          ],
          [
            "设计热效率",
            "≥ 94.5 % (冷凝回收)"
          ],
          [
            "氮氧化物排放",
            "NOx ≤ 30 mg/m³"
          ],
          [
            "腔体工作压力",
            "-0.02 ~ -0.08 MPa (负压真空)"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "燃烧负荷",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_out_temp",
            "label": "热水出水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "water_in_temp",
            "label": "热水回水",
            "unit": "℃",
            "max": 85
          },
          {
            "key": "power_total",
            "label": "辅机折算功率",
            "unit": "kW",
            "max": 650
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-chwp-001",
      "nodeName": "冷冻水泵",
      "name": "冷冻水泵 1#",
      "shortName": "冷冻水泵 1#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 560.0,
      "ratedHeadM": 32.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 1#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-chwp-002",
      "nodeName": "冷冻水泵_2",
      "name": "冷冻水泵 2#",
      "shortName": "冷冻水泵 2#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 560.0,
      "ratedHeadM": 32.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 2#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-chwp-003",
      "nodeName": "冷冻水泵_3",
      "name": "冷冻水泵 3#",
      "shortName": "冷冻水泵 3#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 560.0,
      "ratedHeadM": 32.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷冻水泵 3#",
        "modelSpec": "560m³/h · H=32m · 75kW",
        "desc": "驱动 900RT 磁悬浮主机冷冻水一次主环路输配",
        "params": [
          [
            "额定流量",
            "560 m³/h"
          ],
          [
            "额定扬程",
            "32 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 644.0
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-cwp-001",
      "nodeName": "冷却塔泵",
      "name": "冷却水泵 1#",
      "shortName": "冷却水泵 1#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 680.0,
      "ratedHeadM": 28.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 1#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-cwp-002",
      "nodeName": "冷却塔泵_2",
      "name": "冷却水泵 2#",
      "shortName": "冷却水泵 2#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 680.0,
      "ratedHeadM": 28.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 2#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-cwp-003",
      "nodeName": "冷却塔泵_3",
      "name": "冷却水泵 3#",
      "shortName": "冷却水泵 3#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 680.0,
      "ratedHeadM": 28.0,
      "ratedPowerKw": 75.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "冷却水泵 3#",
        "modelSpec": "680m³/h · H=28m · 75kW",
        "desc": "驱动地下冷凝器至屋面横流冷却塔散热水循环",
        "params": [
          [
            "额定流量",
            "680 m³/h"
          ],
          [
            "额定扬程",
            "28 m"
          ],
          [
            "配套电机功率",
            "75 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 82.5
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 781.9999999999999
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mpp-001",
      "nodeName": "模块机泵",
      "name": "模块机泵 1#",
      "shortName": "模块机泵 1#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 180.0,
      "ratedHeadM": 24.0,
      "ratedPowerKw": 18.5,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 1#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mpp-002",
      "nodeName": "模块机泵_2",
      "name": "模块机泵 2#",
      "shortName": "模块机泵 2#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "standby",
      "ratedFlowM3h": 180.0,
      "ratedHeadM": 24.0,
      "ratedPowerKw": 18.5,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 2#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-mpp-003",
      "nodeName": "模块机泵_3",
      "name": "模块机泵 3#",
      "shortName": "模块机泵 3#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 180.0,
      "ratedHeadM": 24.0,
      "ratedPowerKw": 18.5,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "模块机泵 3#",
        "modelSpec": "180m³/h · H=24m · 18.5kW",
        "desc": "驱动屋面 7 台风冷模块机组独立水力环路（两用一备）",
        "params": [
          [
            "额定流量",
            "180 m³/h"
          ],
          [
            "额定扬程",
            "24 m"
          ],
          [
            "配套电机功率",
            "18.5 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 60 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 206.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-bp-001",
      "nodeName": "锅炉泵",
      "name": "锅炉循环泵 1#",
      "shortName": "锅炉循环泵 1#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 200.0,
      "ratedHeadM": 26.0,
      "ratedPowerKw": 22.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 1#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-bp-002",
      "nodeName": "锅炉泵_2",
      "name": "锅炉循环泵 2#",
      "shortName": "锅炉循环泵 2#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "running",
      "ratedFlowM3h": 200.0,
      "ratedHeadM": 26.0,
      "ratedPowerKw": 22.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 2#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-bp-003",
      "nodeName": "锅炉泵_3",
      "name": "锅炉循环泵 3#",
      "shortName": "锅炉循环泵 3#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "initialStatus": "standby",
      "ratedFlowM3h": 200.0,
      "ratedHeadM": 26.0,
      "ratedPowerKw": 22.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "水泵机组",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "锅炉循环泵 3#",
        "modelSpec": "200m³/h · H=26m · 22kW",
        "desc": "耐高温机械密封热水循环泵，服务冬季采暖与医用热交换（耐温 ≤95℃）",
        "params": [
          [
            "额定流量",
            "200 m³/h"
          ],
          [
            "额定扬程",
            "26 m"
          ],
          [
            "配套电机功率",
            "22 kW (IE4 高效变频)"
          ],
          [
            "额定转速",
            "1480 r/min"
          ],
          [
            "变频调速范围",
            "30 ~ 50 Hz"
          ],
          [
            "最高允许介质温度",
            "≤ 95 ℃"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "pv_power_kw",
            "label": "电机功率",
            "unit": "kW",
            "max": 30
          },
          {
            "key": "flow_m3h",
            "label": "实时流量",
            "unit": "m³/h",
            "max": 229.99999999999997
          },
          {
            "key": "inverter_temp_c",
            "label": "变频器温度",
            "unit": "℃",
            "max": 85
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-ct-001",
      "nodeName": "冷却塔",
      "name": "方形横流超低噪冷却塔 1#",
      "shortName": "冷却塔 1#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_FAN",
      "role": "terminal_fans",
      "initialStatus": "running",
      "ratedFlowM3h": 700.0,
      "ratedPowerKw": 11.0,
      "techSpec": {
        "category": "cooling",
        "categoryName": "冷却塔组",
        "categoryColor": "#818cf8",
        "categoryIcon": "≋",
        "shortName": "冷却塔 1#",
        "modelSpec": "700m³/h · 超低噪横流式",
        "desc": "服务于 900RT 磁悬浮离心机水冷散热，配备 Φ2.4m 大弦长铝合金宽叶变频风机与收水器，照顾住院病房夜间静音要求。",
        "params": [
          [
            "额定冷却水量",
            "700 m³/h"
          ],
          [
            "进 / 出塔水温",
            "37 / 32 ℃ (湿球 28 ℃)"
          ],
          [
            "设计逼近度",
            "4.0 ℃"
          ],
          [
            "风机叶轮直径",
            "Φ 2400 mm"
          ],
          [
            "风机电机功率",
            "11.0 kW 变频直驱"
          ],
          [
            "飘水损失率",
            "≤ 0.001 %"
          ]
        ],
        "metricDefs": [
          {
            "key": "fan_freq_hz",
            "label": "风机频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "ess_power_kw",
            "label": "风机功率",
            "unit": "kW",
            "max": 15
          },
          {
            "key": "water_in_temp",
            "label": "进塔水温",
            "unit": "℃",
            "max": 45
          },
          {
            "key": "water_out_temp",
            "label": "出塔水温",
            "unit": "℃",
            "max": 40
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-ct-002",
      "nodeName": "冷却塔_2",
      "name": "方形横流超低噪冷却塔 2#",
      "shortName": "冷却塔 2#",
      "profileId": "dp-inv",
      "deviceType": "HVAC_FAN",
      "role": "terminal_fans",
      "initialStatus": "running",
      "ratedFlowM3h": 700.0,
      "ratedPowerKw": 11.0,
      "techSpec": {
        "category": "cooling",
        "categoryName": "冷却塔组",
        "categoryColor": "#818cf8",
        "categoryIcon": "≋",
        "shortName": "冷却塔 2#",
        "modelSpec": "700m³/h · 超低噪横流式",
        "desc": "服务于 900RT 磁悬浮离心机水冷散热，配备 Φ2.4m 大弦长铝合金宽叶变频风机与收水器，照顾住院病房夜间静音要求。",
        "params": [
          [
            "额定冷却水量",
            "700 m³/h"
          ],
          [
            "进 / 出塔水温",
            "37 / 32 ℃ (湿球 28 ℃)"
          ],
          [
            "设计逼近度",
            "4.0 ℃"
          ],
          [
            "风机叶轮直径",
            "Φ 2400 mm"
          ],
          [
            "风机电机功率",
            "11.0 kW 变频直驱"
          ],
          [
            "飘水损失率",
            "≤ 0.001 %"
          ]
        ],
        "metricDefs": [
          {
            "key": "fan_freq_hz",
            "label": "风机频率",
            "unit": "Hz",
            "max": 50
          },
          {
            "key": "ess_power_kw",
            "label": "风机功率",
            "unit": "kW",
            "max": 15
          },
          {
            "key": "water_in_temp",
            "label": "进塔水温",
            "unit": "℃",
            "max": 45
          },
          {
            "key": "water_out_temp",
            "label": "出塔水温",
            "unit": "℃",
            "max": 40
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-softener",
      "nodeName": "软化水设备",
      "name": "全自动双罐软化水设备",
      "shortName": "软化水装置",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "软化水装置",
        "modelSpec": "15m³/h · 双罐流量再生",
        "desc": "采用强酸性钠离子交换树脂双罐一用一备自动切换再生，从源头杜绝真空锅炉与板式换热器结垢。",
        "params": [
          [
            "额定产水量",
            "15 m³/h"
          ],
          [
            "树脂罐规格",
            "Φ1000 × 1800 mm × 2"
          ],
          [
            "出水残余硬度",
            "≤ 0.03 mmol/L"
          ],
          [
            "工作压力",
            "0.20 ~ 0.50 MPa"
          ]
        ],
        "metricDefs": [
          {
            "key": "water_hardness_mmol",
            "label": "出水硬度",
            "unit": "mmol/L",
            "max": 0.1
          },
          {
            "key": "vessel_pressure_mpa",
            "label": "供水压力",
            "unit": "MPa",
            "max": 0.6
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-vessel",
      "nodeName": "定压补水装置",
      "name": "真空脱气变频定压补水装置",
      "shortName": "定压补水机组",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "定压补水机组",
        "modelSpec": "1000L · 0.35MPa 恒压脱气",
        "desc": "维持 10 号住院楼 42.2m 水系统静压稳定在 0.35 MPa，并持续析出循环水游离氧防止管网气阻氧蚀。",
        "params": [
          [
            "隔膜气压罐容积",
            "1000 L"
          ],
          [
            "定压整定值",
            "0.35 MPa"
          ],
          [
            "额定补水流量",
            "12 m³/h · 扬程 50 m"
          ],
          [
            "补水泵功率",
            "2 × 4.0 kW"
          ]
        ],
        "metricDefs": [
          {
            "key": "vessel_pressure_mpa",
            "label": "系统定压",
            "unit": "MPa",
            "max": 0.6
          },
          {
            "key": "tank_level_pct",
            "label": "缓冲容量",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-tank",
      "nodeName": "不锈钢水箱",
      "name": "SUS304 食品级不锈钢软水箱",
      "shortName": "不锈钢软水箱",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "不锈钢软水箱",
        "modelSpec": "10m³ · SUS304 模压拼装",
        "desc": "储存合格除盐软化水，配备超声波液位变送器与高低液位浮球双重联锁保护。",
        "params": [
          [
            "有效容积",
            "10.0 m³"
          ],
          [
            "箱体材质",
            "食品级 SUS304 不锈钢"
          ],
          [
            "外形尺寸",
            "2200 × 2800 × 2750 mm"
          ],
          [
            "液位低限联锁",
            "≤ 20 % 停补水泵"
          ]
        ],
        "metricDefs": [
          {
            "key": "tank_level_pct",
            "label": "水箱液位",
            "unit": "%",
            "max": 100
          },
          {
            "key": "water_hardness_mmol",
            "label": "储水硬度",
            "unit": "mmol/L",
            "max": 0.1
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-bdose",
      "nodeName": "锅炉加药",
      "name": "锅炉系统自动阻垢缓蚀加药装置",
      "shortName": "锅炉加药装置",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "锅炉加药装置",
        "modelSpec": "2×100L · 计量泵自动投加",
        "desc": "针对采暖热水闭式环路自动维持弱碱性 pH 与除氧剂浓度，延长真空锅炉换热管束寿命。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L (PE 耐腐)"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h 无级调节"
          ],
          [
            "最高投加背压",
            "1.0 MPa"
          ],
          [
            "联锁信号",
            "与锅炉循环泵同步投切"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-mdose",
      "nodeName": "磁悬浮加药",
      "name": "磁悬浮冷机水系统水质稳定加药装置",
      "shortName": "磁悬浮加药",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "磁悬浮加药",
        "modelSpec": "2×100L · ORP/电导率联锁",
        "desc": "在线监测冷却/冷冻水质电导率自动投加杀菌灭藻剂与铜管缓蚀剂，确保磁悬浮冷凝器零生物粘泥附着。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h"
          ],
          [
            "电导率排污上限",
            "≤ 1800 μS/cm"
          ],
          [
            "药剂类型",
            "有机膦阻垢剂 + 非氧化杀菌剂"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-wt-pdose",
      "nodeName": "模块机加药",
      "name": "屋面模块机乙二醇防冻缓蚀加药装置",
      "shortName": "模块机加药",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "water",
        "categoryName": "水处理",
        "categoryColor": "#2dd4bf",
        "categoryIcon": "◍",
        "shortName": "模块机加药",
        "modelSpec": "2×100L · 防冻缓蚀投加",
        "desc": "定期补充乙二醇水系统专用钼酸盐复合缓蚀剂，防止乙二醇酸化腐蚀屋面模块机钎焊板式换热器。",
        "params": [
          [
            "溶药箱容积",
            "2 × 100 L"
          ],
          [
            "计量泵流量",
            "0 ~ 9.0 L/h"
          ],
          [
            "防冻液冰点控制",
            "-12 ℃ (25% 乙二醇)"
          ],
          [
            "pH 控制区间",
            "8.0 ~ 9.5"
          ]
        ],
        "metricDefs": [
          {
            "key": "dosing_rate_lh",
            "label": "加药速率",
            "unit": "L/h",
            "max": 10
          },
          {
            "key": "tank_level_pct",
            "label": "药箱液位",
            "unit": "%",
            "max": 100
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-hdr-collector",
      "nodeName": "集水器",
      "name": "DN600 地下机房总回水集水器",
      "shortName": "DN600 总集水器",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "header",
        "categoryName": "分集水器",
        "categoryColor": "#f472b6",
        "categoryIcon": "≡",
        "shortName": "DN600 总集水器",
        "modelSpec": "DN600 · L=3600mm · 1.0MPa",
        "desc": "汇集 10 号住院楼、门诊楼、手术医技楼各分区空调回水，配备远传温度压力变送器与底部定期排污阀。",
        "params": [
          [
            "筒体公称直径",
            "DN600 (无缝钢管)"
          ],
          [
            "筒体总长",
            "3600 mm"
          ],
          [
            "设计承压等级",
            "PN 1.0 MPa"
          ],
          [
            "接管回路数",
            "6 路分区回水 + 平衡旁通"
          ],
          [
            "保温结构",
            "50 mm 橡塑绝热 + 铝皮护壳"
          ]
        ],
        "metricDefs": [
          {
            "key": "header_temp_c",
            "label": "母管水温",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "header_pressure_mpa",
            "label": "母管压力",
            "unit": "MPa",
            "max": 1.0
          }
        ]
      }
    },
    {
      "id": "dev-sx5h-hdr-distributor",
      "nodeName": "分水器",
      "name": "DN600 地下机房总供水分水器",
      "shortName": "DN600 总分水器",
      "profileId": "dp-plc",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "initialStatus": "running",
      "techSpec": {
        "category": "header",
        "categoryName": "分集水器",
        "categoryColor": "#f472b6",
        "categoryIcon": "≡",
        "shortName": "DN600 总分水器",
        "modelSpec": "DN600 · L=3600mm · 1.0MPa",
        "desc": "将冷热源产出的 7℃ 冷冻水或采暖热水按病房、手术洁净区、门诊医技区独立计量回路精准分配。",
        "params": [
          [
            "筒体公称直径",
            "DN600 (无缝钢管)"
          ],
          [
            "筒体总长",
            "3600 mm"
          ],
          [
            "设计承压等级",
            "PN 1.0 MPa"
          ],
          [
            "接管回路数",
            "6 路独立电动调节供水支路"
          ],
          [
            "压差旁通整定",
            "ΔP = 0.12 MPa 自动泄压"
          ]
        ],
        "metricDefs": [
          {
            "key": "header_temp_c",
            "label": "母管水温",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "header_pressure_mpa",
            "label": "母管压力",
            "unit": "MPa",
            "max": 1.0
          }
        ]
      }
    }
  ]
} as ShowcaseSceneSpec;

export const TIANJIAO_CHILLER_SCENE_SPEC: ShowcaseSceneSpec = {
  "id": "scene-tianjiao-chiller",
  "kind": "tianjiao-chiller",
  "name": "天骄科技园 · 风冷热泵冷热机柜组",
  "modelType": "glb",
  "modelUrl": "/models/tianjiao.glb",
  "camera": {
    "position": [
      1.0,
      2.8,
      5.2
    ],
    "target": [
      -0.8,
      -0.08,
      0.0
    ],
    "fov": 45.0,
    "space": "norm"
  },
  "viewPresets": [
    {
      "id": "overview",
      "label": "总览",
      "pos": [
        1.0,
        2.8,
        5.2
      ],
      "target": [
        -0.8,
        -0.08,
        0.0
      ],
      "space": "norm"
    },
    {
      "id": "plc1",
      "label": "1#~5# 机群(PLC-1)",
      "pos": [
        15.5,
        6.2,
        -1.5
      ],
      "target": [
        2.7,
        1.0,
        -1.5
      ],
      "space": "model"
    },
    {
      "id": "plc2",
      "label": "6#~9# 机群(PLC-2)",
      "pos": [
        15.5,
        6.2,
        10.2
      ],
      "target": [
        2.7,
        1.0,
        10.2
      ],
      "space": "model"
    },
    {
      "id": "pumps",
      "label": "循环水泵区",
      "pos": [
        11.5,
        4.4,
        4.3
      ],
      "target": [
        1.8,
        0.8,
        4.3
      ],
      "space": "model"
    },
    {
      "id": "plc",
      "label": "群控PLC柜",
      "pos": [
        10.8,
        3.8,
        -5.8
      ],
      "target": [
        0.8,
        1.0,
        -6.0
      ],
      "space": "model"
    }
  ],
  "campusEnv": null,
  "plantEnv": {
    "defaultTheme": "industrial-dark",
    "allowOutdoorSky": true,
    "loaderSpec": {
      "style": "plant-snowflake",
      "subtitle": "CARRIER 30RQ · 1 GATEWAY + 9 UNITS"
    },
    "branchUnitByPipe": {
      "L-109": 0,
      "L-120": 0,
      "L-108": 1,
      "L-112": 1,
      "L-107": 2,
      "L-113": 2,
      "L-106": 3,
      "L-114": 3,
      "L-110": 4,
      "L-115": 4,
      "L-104": 5,
      "L-116": 5,
      "L-103": 6,
      "L-117": 6,
      "L-102": 7,
      "L-118": 7,
      "L-101-4": 8,
      "L-119": 8
    },
    "equipmentCategories": [
      {
        "id": "all",
        "name": "全部",
        "color": "#94a3b8",
        "icon": "◈"
      },
      {
        "id": "module",
        "name": "开利热泵主机",
        "color": "#38bdf8",
        "icon": "❄"
      },
      {
        "id": "pump",
        "name": "循环水泵",
        "color": "#a3e635",
        "icon": "⟳"
      },
      {
        "id": "plc",
        "name": "群控PLC柜",
        "color": "#818cf8",
        "icon": "▤"
      }
    ],
    "pipeColorRules": [
      {
        "medium": "supply_water",
        "label": "空调供水干支管",
        "spec": "供水蓝 #3E7CA6 · DN65~DN150",
        "hex": "#3E7CA6",
        "prefixes": [
          "L-105",
          "L-106",
          "L-107",
          "L-108",
          "L-109",
          "L-110",
          "L-102",
          "L-103",
          "L-104",
          "L-101-4",
          "L-121",
          "L-122"
        ]
      },
      {
        "medium": "return_water",
        "label": "空调回水干支管",
        "spec": "回水蓝 #3E7CA6 · DN65~DN150",
        "hex": "#3E7CA6",
        "prefixes": [
          "L-101-1",
          "L-101-2",
          "L-101-3",
          "L-111",
          "L-112",
          "L-113",
          "L-114",
          "L-115",
          "L-116",
          "L-117",
          "L-118",
          "L-119",
          "L-120"
        ]
      }
    ],
    "flowLoops": [
      {
        "id": "loop-tj-main",
        "name": "开利 9 模块并联异程供回水主环路",
        "color": "#3E7CA6",
        "route": "回水总管 → 立式管道离心泵(1#~2#) → 1#~9# 开利 30RQ130VHS 板式换热器 → 电动蝶阀 XV-102~110 → 供水总管"
      },
      {
        "id": "loop-tj-rs485",
        "name": "现场 RS485 群控采集链路",
        "color": "#38bdf8",
        "route": "天骄边缘网关 (TJ-GW-01) → PLC-1 (1#~5# 机组) + PLC-2 (6#~9# 机组) → 平台 /api/ws 实时推送"
      }
    ]
  },
  "objectBindings": [
    {
      "nodeName": "1",
      "shortName": "1# 开利热泵",
      "label": "1# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-1(#1)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "1# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#1)",
        "desc": "天骄科技园现场 #1 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #1）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #1"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "2",
      "shortName": "2# 开利热泵",
      "label": "2# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-1(#2)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 1,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "2# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#2)",
        "desc": "天骄科技园现场 #2 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #2）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #2"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "3",
      "shortName": "3# 开利热泵",
      "label": "3# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-1(#3)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 2,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "3# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#3)",
        "desc": "天骄科技园现场 #3 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #3）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #3"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "4",
      "shortName": "4# 开利热泵",
      "label": "4# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-1(#4)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 3,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "4# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#4)",
        "desc": "天骄科技园现场 #4 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #4）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #4"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "5",
      "shortName": "5# 开利热泵",
      "label": "5# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-1(#5)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 4,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "5# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#5)",
        "desc": "天骄科技园现场 #5 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #5）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #5"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "6",
      "shortName": "6# 开利热泵",
      "label": "6# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-2(#6)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 5,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "6# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#6)",
        "desc": "天骄科技园现场 #6 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #6）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #6"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "7",
      "shortName": "7# 开利热泵",
      "label": "7# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-2(#7)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 6,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "7# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#7)",
        "desc": "天骄科技园现场 #7 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #7）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #7"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "8",
      "shortName": "8# 开利热泵",
      "label": "8# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-2(#8)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 7,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "8# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#8)",
        "desc": "天骄科技园现场 #8 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #8）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #8"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "9",
      "shortName": "9# 开利热泵",
      "label": "9# 开利风冷热泵机组",
      "category": "module",
      "modelSpec": "30RQ130VHS · 130kW · PLC-2(#9)",
      "hmiRole": "heat_pump_units",
      "hmiIndex": 8,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "9# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#9)",
        "desc": "天骄科技园现场 #9 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #9）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #9"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "nodeName": "立式管道离心泵",
      "shortName": "循环水泵 1#",
      "label": "1# 立式管道离心泵",
      "category": "pump",
      "modelSpec": "立式管道离心泵 · 变频一用一备",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 0,
      "techSpec": {
        "category": "pump",
        "categoryName": "循环水泵",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "循环水泵 1#",
        "modelSpec": "立式管道离心泵 · 变频一用一备",
        "desc": "驱动天骄科技园 9 台开利风冷热泵集中水力输配环路（后续待水泵协议文档到位接入独立电参量）。",
        "params": [
          [
            "水泵型式",
            "立式管道离心循环泵"
          ],
          [
            "运行方式",
            "变频调速 · 一用一备联锁"
          ],
          [
            "联锁保护",
            "先开泵建立水流后启动热泵压缩机"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          }
        ]
      }
    },
    {
      "nodeName": "立式管道离心泵_2",
      "shortName": "循环水泵 2#",
      "label": "2# 立式管道离心泵",
      "category": "pump",
      "modelSpec": "立式管道离心泵 · 变频一用一备",
      "hmiRole": "circulation_pumps",
      "hmiIndex": 1,
      "techSpec": {
        "category": "pump",
        "categoryName": "循环水泵",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "循环水泵 2#",
        "modelSpec": "立式管道离心泵 · 变频一用一备",
        "desc": "驱动天骄科技园 9 台开利风冷热泵集中水力输配环路（后续待水泵协议文档到位接入独立电参量）。",
        "params": [
          [
            "水泵型式",
            "立式管道离心循环泵"
          ],
          [
            "运行方式",
            "变频调速 · 一用一备联锁"
          ],
          [
            "联锁保护",
            "先开泵建立水流后启动热泵压缩机"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          }
        ]
      }
    },
    {
      "nodeName": "PLC控制柜",
      "shortName": "PLC-1 控制柜",
      "label": "PLC-1 群控控制柜 (1#~5# 机组)",
      "category": "plc",
      "modelSpec": "RS485 群控柜 · 管辖 1#~5# 机组",
      "hmiRole": "plc_controllers",
      "hmiIndex": 0,
      "techSpec": {
        "category": "plc",
        "categoryName": "群控PLC柜",
        "categoryColor": "#818cf8",
        "categoryIcon": "▤",
        "shortName": "PLC-1 控制柜",
        "modelSpec": "RS485 群控柜 · 管辖 1#~5# 机组",
        "desc": "现场群控柜 PLC-1，上行经 RS485 接入天骄科技园边缘采集网关，下行轮询 1#~5# 机组。",
        "params": [
          [
            "管辖范围",
            "1#~5# 机组"
          ],
          [
            "上行总线",
            "RS485 Modbus RTU (9600-8-N-1)"
          ],
          [
            "扫描周期",
            "≥ 500 ms · 响应延时 ≤ 30 ms"
          ]
        ],
        "metricDefs": []
      }
    },
    {
      "nodeName": "PLC控制柜_2",
      "shortName": "PLC-2 控制柜",
      "label": "PLC-2 群控控制柜 (6#~9# 机组)",
      "category": "plc",
      "modelSpec": "RS485 群控柜 · 管辖 6#~9# 机组",
      "hmiRole": "plc_controllers",
      "hmiIndex": 1,
      "techSpec": {
        "category": "plc",
        "categoryName": "群控PLC柜",
        "categoryColor": "#818cf8",
        "categoryIcon": "▤",
        "shortName": "PLC-2 控制柜",
        "modelSpec": "RS485 群控柜 · 管辖 6#~9# 机组",
        "desc": "现场群控柜 PLC-2，上行经 RS485 接入天骄科技园边缘采集网关，下行轮询 6#~9# 机组。",
        "params": [
          [
            "管辖范围",
            "6#~9# 机组"
          ],
          [
            "上行总线",
            "RS485 Modbus RTU (9600-8-N-1)"
          ],
          [
            "扫描周期",
            "≥ 500 ms · 响应延时 ≤ 30 ms"
          ]
        ],
        "metricDefs": []
      }
    }
  ],
  "equipmentCatalog": [
    {
      "id": "tj-hp-01",
      "nodeName": "1",
      "name": "1# 开利风冷热泵机组",
      "shortName": "1# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 0,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "1# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#1)",
        "desc": "天骄科技园现场 #1 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #1）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #1"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-02",
      "nodeName": "2",
      "name": "2# 开利风冷热泵机组",
      "shortName": "2# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 1,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "2# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#2)",
        "desc": "天骄科技园现场 #2 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #2）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #2"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-03",
      "nodeName": "3",
      "name": "3# 开利风冷热泵机组",
      "shortName": "3# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 2,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "3# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#3)",
        "desc": "天骄科技园现场 #3 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #3）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #3"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-04",
      "nodeName": "4",
      "name": "4# 开利风冷热泵机组",
      "shortName": "4# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 3,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "4# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#4)",
        "desc": "天骄科技园现场 #4 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #4）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #4"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-05",
      "nodeName": "5",
      "name": "5# 开利风冷热泵机组",
      "shortName": "5# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 4,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "5# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-1(#5)",
        "desc": "天骄科技园现场 #5 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-1，从站地址 #5）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-1 → RS485 从站 #5"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-06",
      "nodeName": "6",
      "name": "6# 开利风冷热泵机组",
      "shortName": "6# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 5,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "6# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#6)",
        "desc": "天骄科技园现场 #6 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #6）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #6"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-07",
      "nodeName": "7",
      "name": "7# 开利风冷热泵机组",
      "shortName": "7# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 6,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "7# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#7)",
        "desc": "天骄科技园现场 #7 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #7）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #7"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-08",
      "nodeName": "8",
      "name": "8# 开利风冷热泵机组",
      "shortName": "8# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 7,
      "initialStatus": "running",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "8# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#8)",
        "desc": "天骄科技园现场 #8 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #8）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #8"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-hp-09",
      "nodeName": "9",
      "name": "9# 开利风冷热泵机组",
      "shortName": "9# 开利热泵",
      "deviceType": "HVAC_HEAT_PUMP",
      "role": "heat_pump_units",
      "hmiIndex": 8,
      "initialStatus": "standby",
      "ratedCoolingKw": 130.0,
      "techSpec": {
        "category": "module",
        "categoryName": "开利热泵主机",
        "categoryColor": "#38bdf8",
        "categoryIcon": "❄",
        "shortName": "9# 开利热泵",
        "modelSpec": "30RQ130VHS · 130kW · PLC-2(#9)",
        "desc": "天骄科技园现场 #9 开利涡旋式风冷热泵机组（RS485 Modbus RTU 9600-8-N-1，归属群控柜 PLC-2，从站地址 #9）。",
        "params": [
          [
            "品牌 / 型号",
            "开利 Carrier · 30RQ130VHS"
          ],
          [
            "额定制冷 / 制热量",
            "130.0 kW / 140.0 kW"
          ],
          [
            "额定输入电功率",
            "41.8 kW"
          ],
          [
            "水侧额定流量 / 压降",
            "22.4 m³/h / 45 kPa"
          ],
          [
            "顶部轴流风机",
            "双轴流低噪风机 × 2"
          ],
          [
            "群控与通讯拓扑",
            "1#边缘网关 → PLC-2 → RS485 从站 #9"
          ],
          [
            "远程控制寄存器",
            "40051启停 · 40052冷热 · 40057复位 · 40062/63设温"
          ]
        ],
        "metricDefs": [
          {
            "key": "load_rate",
            "label": "加载容量",
            "unit": "%",
            "max": 100
          },
          {
            "key": "outlet_water_temp_c",
            "label": "出水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "inlet_water_temp_c",
            "label": "进水温度",
            "unit": "℃",
            "max": 60
          },
          {
            "key": "active_power_kw",
            "label": "输入功率",
            "unit": "kW",
            "max": 55
          },
          {
            "key": "cop",
            "label": "实时能效 COP",
            "unit": "",
            "max": 6
          }
        ]
      }
    },
    {
      "id": "tj-pump-01",
      "nodeName": "立式管道离心泵",
      "name": "1# 立式管道离心泵",
      "shortName": "循环水泵 1#",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "hmiIndex": 0,
      "initialStatus": "running",
      "ratedPowerKw": 15.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "循环水泵",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "循环水泵 1#",
        "modelSpec": "立式管道离心泵 · 变频一用一备",
        "desc": "驱动天骄科技园 9 台开利风冷热泵集中水力输配环路（后续待水泵协议文档到位接入独立电参量）。",
        "params": [
          [
            "水泵型式",
            "立式管道离心循环泵"
          ],
          [
            "运行方式",
            "变频调速 · 一用一备联锁"
          ],
          [
            "联锁保护",
            "先开泵建立水流后启动热泵压缩机"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          }
        ]
      }
    },
    {
      "id": "tj-pump-02",
      "nodeName": "立式管道离心泵_2",
      "name": "2# 立式管道离心泵",
      "shortName": "循环水泵 2#",
      "deviceType": "HVAC_PUMP",
      "role": "circulation_pumps",
      "hmiIndex": 1,
      "initialStatus": "standby",
      "ratedPowerKw": 15.0,
      "techSpec": {
        "category": "pump",
        "categoryName": "循环水泵",
        "categoryColor": "#a3e635",
        "categoryIcon": "⟳",
        "shortName": "循环水泵 2#",
        "modelSpec": "立式管道离心泵 · 变频一用一备",
        "desc": "驱动天骄科技园 9 台开利风冷热泵集中水力输配环路（后续待水泵协议文档到位接入独立电参量）。",
        "params": [
          [
            "水泵型式",
            "立式管道离心循环泵"
          ],
          [
            "运行方式",
            "变频调速 · 一用一备联锁"
          ],
          [
            "联锁保护",
            "先开泵建立水流后启动热泵压缩机"
          ]
        ],
        "metricDefs": [
          {
            "key": "pump_freq",
            "label": "运行频率",
            "unit": "Hz",
            "max": 50
          }
        ]
      }
    },
    {
      "id": "tj-plc-01",
      "nodeName": "PLC控制柜",
      "name": "PLC-1 群控控制柜 (1#~5# 机组)",
      "shortName": "PLC-1 控制柜",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "hmiIndex": 0,
      "initialStatus": "running",
      "techSpec": {
        "category": "plc",
        "categoryName": "群控PLC柜",
        "categoryColor": "#818cf8",
        "categoryIcon": "▤",
        "shortName": "PLC-1 控制柜",
        "modelSpec": "RS485 群控柜 · 管辖 1#~5# 机组",
        "desc": "现场群控柜 PLC-1，上行经 RS485 接入天骄科技园边缘采集网关，下行轮询 1#~5# 机组。",
        "params": [
          [
            "管辖范围",
            "1#~5# 机组"
          ],
          [
            "上行总线",
            "RS485 Modbus RTU (9600-8-N-1)"
          ],
          [
            "扫描周期",
            "≥ 500 ms · 响应延时 ≤ 30 ms"
          ]
        ],
        "metricDefs": []
      }
    },
    {
      "id": "tj-plc-02",
      "nodeName": "PLC控制柜_2",
      "name": "PLC-2 群控控制柜 (6#~9# 机组)",
      "shortName": "PLC-2 控制柜",
      "deviceType": "PLC_CONTROLLER",
      "role": "plc_controllers",
      "hmiIndex": 1,
      "initialStatus": "running",
      "techSpec": {
        "category": "plc",
        "categoryName": "群控PLC柜",
        "categoryColor": "#818cf8",
        "categoryIcon": "▤",
        "shortName": "PLC-2 控制柜",
        "modelSpec": "RS485 群控柜 · 管辖 6#~9# 机组",
        "desc": "现场群控柜 PLC-2，上行经 RS485 接入天骄科技园边缘采集网关，下行轮询 6#~9# 机组。",
        "params": [
          [
            "管辖范围",
            "6#~9# 机组"
          ],
          [
            "上行总线",
            "RS485 Modbus RTU (9600-8-N-1)"
          ],
          [
            "扫描周期",
            "≥ 500 ms · 响应延时 ≤ 30 ms"
          ]
        ],
        "metricDefs": []
      }
    }
  ]
} as ShowcaseSceneSpec;

export function isShowcaseBuiltinScene(spec: ShowcaseSceneSpec): boolean {
  return (
    spec.kind === "sx5h-campus" ||
    spec.kind === "sx5h-basement" ||
    spec.kind === "tianjiao-chiller"
  );
}

/**
 * 为无 `extras.hmi` 的实景 GLB（如医院全院区 20 栋楼宇、10 号楼地下 32 台机组管网）及标准展示场景
 * 直接从权威声明式规格合成完整的 `ParsedHmiScene`，使设计页 `/studio/editor/:sceneId` 在不下载
 * 37.7 MB GLB 入 IndexedDB 的前提下毫秒级打开并支持完整的对象查找、点选绑定与 AI 搭建。
 */
export function buildSyntheticHmiFromShowcaseSpec(spec: ShowcaseSceneSpec): ParsedHmiScene {
  const devices: HmiDevice[] = [];
  const bindables: BindableSignal[] = [];
  const nodeNames: string[] = [];
  const seenNodes = new Set<string>();

  const catalogByNode = new Map<string, Record<string, any>>();
  for (const eq of spec.equipmentCatalog || []) {
    if (eq?.nodeName) catalogByNode.set(String(eq.nodeName), eq);
  }

  for (const ob of spec.objectBindings || []) {
    const node = String(ob?.nodeName || "").trim();
    if (!node || seenNodes.has(node)) continue;
    seenNodes.add(node);
    nodeNames.push(node);
    const cat = catalogByNode.get(node);
    const techSpec = cat?.techSpec || ob?.techSpec || null;
    const metricDefs: Array<{ key: string; label: string; unit?: string }> = Array.isArray(techSpec?.metricDefs)
      ? techSpec.metricDefs
      : spec.campusEnv
        ? [
            { key: "active_power_kw", label: "实时功率", unit: "kW" },
            { key: "load_rate", label: "负荷率", unit: "%" },
          ]
        : [
            { key: "outlet_water_temp_c", label: "出水温度", unit: "℃" },
            { key: "inlet_water_temp_c", label: "进水温度", unit: "℃" },
            { key: "load_rate", label: "加载率", unit: "%" },
            { key: "active_power_kw", label: "实时功率", unit: "kW" },
          ];

    const isControllable = !spec.campusEnv && ob?.action !== "scene_jump";
    const entityName = String(ob?.label || cat?.name || ob?.shortName || node);

    devices.push({
      node,
      name: entityName,
      tag: String(ob?.bldgKey || ob?.category || "unit"),
      model: String(techSpec?.modelSpec || ob?.modelSpec || ""),
      modelName: String(ob?.shortName || entityName),
      hasNameplateControls: isControllable,
      actions: isControllable
        ? [
            { id: "start", label: "启动运行", on: true, kind: "power" },
            { id: "stop", label: "远程停机", on: false, kind: "power" },
            { id: "reset_fault", label: "故障复位", kind: "reset" },
          ]
        : [],
      data: metricDefs.map((m) => ({ name: m.label || m.key, unit: m.unit || "" })),
    });

    bindables.push({
      id: `${node}:state:runtime_status`,
      entityNode: node,
      entityName,
      entityKind: "device",
      kind: "state",
      name: "runtime_status",
      label: "运行六态",
      valueType: "text",
      defaultValue: String(cat?.initialStatus || "running"),
    });

    for (const m of metricDefs) {
      bindables.push({
        id: `${node}:telemetry:${m.key}`,
        entityNode: node,
        entityName,
        entityKind: "device",
        kind: "telemetry",
        name: m.key,
        label: m.label || m.key,
        ...(m.unit ? { unit: m.unit } : {}),
        valueType: "number",
      });
    }

    if (isControllable) {
      bindables.push(
        {
          id: `${node}:action:start`,
          entityNode: node,
          entityName,
          entityKind: "device",
          kind: "action",
          name: "start",
          label: "启动运行",
          valueType: "boolean",
        },
        {
          id: `${node}:action:stop`,
          entityNode: node,
          entityName,
          entityKind: "device",
          kind: "action",
          name: "stop",
          label: "远程停机",
          valueType: "boolean",
        },
      );
    }
  }

  const pipes: HmiPipe[] = [];
  for (const rule of spec.plantEnv?.pipeColorRules || []) {
    for (const prefix of rule?.prefixes || []) {
      const pNode = String(prefix);
      if (!pNode || seenNodes.has(pNode)) continue;
      seenNodes.add(pNode);
      nodeNames.push(pNode);
      pipes.push({
        node: pNode,
        no: pNode,
        name: `${rule.label || pNode} (${pNode})`,
        mediumLabel: String(rule.label || rule.medium || ""),
        flowOn: true,
        valves: [],
        instruments: [],
      });
    }
  }

  return {
    schema: "hmi-scene/1",
    name: spec.name,
    units: "m",
    up: "Y",
    source: "hmi-extras",
    devices,
    valves: [],
    instruments: [],
    pipes,
    fittings: [],
    rules: [],
    animations: [],
    bindables,
    nodeNames,
  };
}

export function buildEntitiesFromShowcaseSpec(
  spec: ShowcaseSceneSpec,
  assetId = `showcase:${spec.id}`,
): SceneEntity[] {
  const seen = new Set<string>();
  const out: SceneEntity[] = [];
  for (const ob of spec.objectBindings || []) {
    const node = String(ob?.nodeName || "").trim();
    if (!node || seen.has(node)) continue;
    seen.add(node);
    out.push({
      id: node,
      name: String(ob?.label || ob?.shortName || node),
      nodeName: node,
      assetId,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      visible: true,
    });
  }
  return out;
}

export function resolveDeclarativeShowcaseScene(input: {
  topologyId?: string | null;
  sceneName?: string | null;
  siteName?: string | null;
  packId?: string | null;
  glbObjectKey?: string | null;
  glbFileName?: string | null;
  glbUrl?: string | null;
  fallbackModelUrl?: string | null;
}): ShowcaseSceneSpec {
  const tid = (input.topologyId || "").toLowerCase();
  const hay = `${input.sceneName || ""} ${input.siteName || ""} ${input.glbFileName || ""} ${input.glbUrl || ""} ${input.fallbackModelUrl || ""}`.toLowerCase();
  // 视觉规则与模型来源分离。项目名称或稳定拓扑 ID可以识别天骄套件，
  // 但只要带外部 objectKey，模型字节就必须来自平台对象存储。
  const objectKey = (input.glbObjectKey || "").trim().toLowerCase();
  const hasExternalModelKey = Boolean(objectKey) && !objectKey.startsWith("builtin-model:");

  if (
    tid === "7b24b900-ef37-11f1-ab10-4ba0b32640cd" ||
    tid === "inst-sx5h-basement" ||
    hay.includes("sx5h_basement_plant") ||
    hay.includes("10号楼") ||
    (hay.includes("医院") && (hay.includes("地下") || hay.includes("机房") || hay.includes("冷热源机房")))
  ) {
    return SX5H_BASEMENT_PLANT_SCENE_SPEC;
  }

  if (
    tid === "7ab70310-ef37-11f1-ab10-4ba0b32640cd" ||
    // 平台真实的天骄项目空间拓扑。保留这个稳定 ID，避免依赖用户可改的场景名称。
    tid === "e0fa36b0-04db-11f2-995e-4f5ac42be4fb" ||
    tid === "inst-sx5h-chiller" ||
    hay.includes("tianjiao.glb") ||
    hay.includes("天骄")
  ) {
    if (!hasExternalModelKey) return TIANJIAO_CHILLER_SCENE_SPEC;
    // 外部模型仍沿用天骄的管道、状态和镜头规则，模型字节从平台 objectKey 读取。
    // 已有 blob URL 优先，首屏没有本地资产时直接走鉴权下载接口。
    const suppliedUrl = [input.fallbackModelUrl, input.glbUrl]
      .map((value) => (value || "").trim())
      .find((value) => value && !value.startsWith("/models/"));
    const modelUrl = suppliedUrl || `/api/energy/topology-assets?objectKey=${encodeURIComponent(input.glbObjectKey || "")}`;
    return { ...TIANJIAO_CHILLER_SCENE_SPEC, modelUrl };
  }

  if (
    tid === "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd" ||
    tid === "inst-sx5h-hospital" ||
    tid === "inst-sx5h-campus" ||
    hay.includes("sx5h_real_campus") ||
    hay.includes("shanxi_5th_hospital") ||
    hay.includes("医院") ||
    input.packId === "campus-daynight-v1"
  ) {
    return SX5H_REAL_CAMPUS_SCENE_SPEC;
  }

  const isDemoXinglonghu =
    tid === "7ee58990-ef85-11f1-ab10-4ba0b32640cd" ||
    tid === "7ee58900-ef85-11f1-ab10-4ba0b32640cd" ||
    tid === "inst-demo-multi-energy-park";
  const externalModelUrl = hasExternalModelKey
    ? [input.fallbackModelUrl, input.glbUrl]
        .map((value) => (value || "").trim())
        .find((value) => value && !value.startsWith("/models/")) ||
      `/api/energy/topology-assets?objectKey=${encodeURIComponent(input.glbObjectKey || "")}`
    : null;
  const url = isDemoXinglonghu
    ? "/models/xinglonghu_office_lcc2/scene.lcc2"
    : externalModelUrl || input.fallbackModelUrl || input.glbUrl || "/models/tianjiao.glb";
  const isLcc2Url = /\.lcc2($|\?)/i.test(url);
  const isSplatUrl = !isLcc2Url && /\.splat($|\?)/i.test(url);
  return {
    id: tid || (isLcc2Url ? "scene-demo-xinglonghu-lcc2" : isSplatUrl ? "scene-demo-portalcam-gsplat" : "scene-custom-glb"),
    kind: input.packId === "campus-daynight-v1" ? "generic-campus" : "generic-plant",
    name: input.sceneName || (isDemoXinglonghu ? "平台演示中心 · 兴隆湖办公楼高斯泼溅实景" : "三维数字孪生场景"),
    modelType: isLcc2Url ? "lcc2" : isSplatUrl ? "splat" : "glb",
    modelUrl: url,
    floorSliceEnabled: input.packId === "campus-daynight-v1",
    camera: isDemoXinglonghu
      ? { position: [32.0, 42.0, 18.0], target: [-11.35, 8.0, -32.9], fov: 45, space: "world" }
      : { position: [2.25, 1.95, 3.55], target: [0, -0.08, 0], fov: 40, space: "norm" },
    viewPresets: isDemoXinglonghu
      ? [{ id: "overview", label: "园区鸟瞰", pos: [32.0, 42.0, 18.0], target: [-11.35, 8.0, -32.9], space: "world" }]
      : [{ id: "overview", label: "总览", pos: [2.25, 1.95, 3.55], target: [0, -0.08, 0], space: "norm" }],
    campusEnv: input.packId === "campus-daynight-v1" ? { geoSkyEnabled: true, city: input.siteName || "园区", latitude: 37.81, longitude: 112.56 } : null,
    plantEnv: input.packId === "campus-daynight-v1" ? null : { defaultTheme: "industrial-dark", allowOutdoorSky: true },
    objectBindings: [],
    equipmentCatalog: [],
  };
}
