# Wave8 前端修复证据附录

- 来源报告：`qa/acceptance/artifacts/wave7-nyws-20261228-150636/item3-visual-gate.json`
- 采集目的：为第八批菜单选择器和滚动容器修复提供可复核证据。
- 数据范围：Wave7 nyws 只读 G8 JSON，未补造或合并运行数据。

## 唯一 overflow 失败项

### 1. customer-user / studio / 1600x900

- viewport：`1600x900`
- role/page：`customer-user` / `studio`
- overflow 详情：`{"overflow":{"htmlScrollWidth":1600,"bodyScrollWidth":1600,"clientWidth":1600,"horizontal":false,"scrollbarWidth":0},"edgeOverflow":[{"selector":"div.mdc-linear-progress__bar.mdc-linear-progress__primary-bar","rect":{"left":-1793.09,"top":56,"right":-409.09,"bottom":60,"width":1384,"height":4},"text":""},{"selector":"span.mdc-linear-progress__bar-inner","rect":{"left":-1156.45,"top":56,"right":-1045.73,"bottom":60,"width":110.72,"height":4},"text":""},{"selector":"div.mdc-linear-progress__bar.mdc-linear-progress__secondary-bar","rect":{"left":-543.66,"top":56,"right":840.34,"bottom":60,"width":1384,"height":4},"text":""}]}`

## 全部 multi-scroll 容器

| role | page | viewport | selector | scrollHeight | clientHeight |
| --- | --- | --- | --- | ---: | ---: |
| tenant-admin | studio | 1600x900 | `div.w-full.flex-1` | 1431 | 723 |
| tenant-admin | studio | 1600x900 | `div.tb-list-body.content` | 784 | 752 |
| tenant-admin | studio | 1280x800 | `div.w-full.flex-1` | 1431 | 623 |
| tenant-admin | studio | 1280x800 | `div.tb-list-body.content` | 810 | 652 |
| tenant-admin | studio | 1024x768 | `div.w-full.flex-1` | 1431 | 591 |
| tenant-admin | studio | 1024x768 | `div.tb-list-body.content` | 974 | 620 |
| tenant-admin | runtime | 1600x900 | `div.w-full.flex-1` | 1431 | 723 |
| tenant-admin | runtime | 1600x900 | `div.tb-list-body.content` | 784 | 752 |
| tenant-admin | runtime | 1280x800 | `div.w-full.flex-1` | 1431 | 623 |
| tenant-admin | runtime | 1280x800 | `div.tb-list-body.content` | 810 | 652 |
| tenant-admin | runtime | 1024x768 | `div.w-full.flex-1` | 1431 | 591 |
| tenant-admin | runtime | 1024x768 | `div.tb-list-body.content` | 974 | 620 |
| tenant-admin | overview | 1600x900 | `div.w-full.flex-1` | 1431 | 723 |
| tenant-admin | overview | 1600x900 | `div.tb-list-body.content` | 784 | 752 |
| tenant-admin | overview | 1280x800 | `div.w-full.flex-1` | 1431 | 623 |
| tenant-admin | overview | 1280x800 | `div.tb-list-body.content` | 810 | 652 |
| tenant-admin | overview | 1024x768 | `div.w-full.flex-1` | 1431 | 591 |
| tenant-admin | overview | 1024x768 | `div.tb-list-body.content` | 974 | 620 |
| customer-user | studio | 1280x800 | `div.w-full.flex-1` | 829 | 623 |
| customer-user | studio | 1280x800 | `div.tb-list-body.content` | 817 | 652 |
| customer-user | studio | 1024x768 | `div.w-full.flex-1` | 902 | 591 |
| customer-user | studio | 1024x768 | `div.tb-list-body.content` | 1540 | 574 |
| customer-user | runtime | 1600x900 | `div.w-full.flex-1` | 905 | 723 |
| customer-user | runtime | 1600x900 | `div.tb-list-body.content` | 954 | 752 |
| customer-user | runtime | 1280x800 | `div.w-full.flex-1` | 906 | 623 |
| customer-user | runtime | 1280x800 | `div.tb-list-body.content` | 1048 | 652 |
| customer-user | runtime | 1024x768 | `div.w-full.flex-1` | 906 | 591 |
| customer-user | runtime | 1024x768 | `div.tb-list-body.content` | 1729 | 574 |
| customer-user | overview | 1600x900 | `div.w-full.flex-1` | 906 | 723 |
| customer-user | overview | 1600x900 | `div.tb-list-body.content` | 1037 | 752 |
| customer-user | overview | 1280x800 | `div.w-full.flex-1` | 906 | 623 |
| customer-user | overview | 1280x800 | `div.tb-list-body.content` | 1048 | 652 |
| customer-user | overview | 1024x768 | `div.w-full.flex-1` | 906 | 591 |
| customer-user | overview | 1024x768 | `div.tb-list-body.content` | 1729 | 574 |

- multi-scroll 运行用例：17
- multi-scroll 容器记录：34

## 修复建议边界

- 本附录仅记录选择器和高度证据，不修改业务代码。
- 第八批复核应优先处理 `div.w-full.flex-1` 与 `div.tb-list-body.content` 同时滚动的页面断点，并复核唯一 overflow 项的 MDC linear-progress 离屏动画节点。
