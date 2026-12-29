# Wave10 侧栏与滚动诊断附录

- 来源：`qa/acceptance/artifacts/wave9-nyws-20261228-152059/item3-visual-gate.json`
- 采集范围：Wave9 G8 JSON 精确提取，未执行远端写入。
- 说明：Wave9 的 `scrollContainers` 记录包含 selector、scrollHeight、clientHeight，未持久化容器 rect，因此表中 rect 明确标为“源报告未记录”，避免推测。

## 唯一 overflow 失败项

- role/page/viewport：`customer-user` / `studio` / `1600x900`
- detail：`{"overflow":{"htmlScrollWidth":1600,"bodyScrollWidth":1600,"clientWidth":1600,"horizontal":false,"scrollbarWidth":0},"edgeOverflow":[{"selector":"div.mdc-linear-progress__bar.mdc-linear-progress__primary-bar","rect":{"left":-1793.09,"top":56,"right":-409.09,"bottom":60,"width":1384,"height":4},"text":""},{"selector":"span.mdc-linear-progress__bar-inner","rect":{"left":-1156.45,"top":56,"right":-1045.73,"bottom":60,"width":110.72,"height":4},"text":""},{"selector":"div.mdc-linear-progress__bar.mdc-linear-progress__secondary-bar","rect":{"left":-524,"top":56,"right":860,"bottom":60,"width":1384,"height":4},"text":""}]}`

## 全部 single-scroll 容器记录

| role | page | viewport | selector | scrollHeight | clientHeight | rect |
| --- | --- | --- | --- | ---: | ---: | --- |
| tenant-admin | studio | 1600x900 | `tb-side-menu` | 1431 | 723 | 源报告未记录 |
| tenant-admin | studio | 1600x900 | `div.tb-list-body.content` | 784 | 752 | 源报告未记录 |
| tenant-admin | studio | 1280x800 | `tb-side-menu` | 1431 | 623 | 源报告未记录 |
| tenant-admin | studio | 1280x800 | `div.tb-list-body.content` | 810 | 652 | 源报告未记录 |
| tenant-admin | studio | 1024x768 | `tb-side-menu` | 1431 | 591 | 源报告未记录 |
| tenant-admin | studio | 1024x768 | `div.tb-list-body.content` | 974 | 620 | 源报告未记录 |
| tenant-admin | studio | 768x1024 | `div.tb-list-body.content` | 974 | 892 | 源报告未记录 |
| tenant-admin | runtime | 1600x900 | `tb-side-menu` | 1431 | 723 | 源报告未记录 |
| tenant-admin | runtime | 1600x900 | `div.tb-list-body.content` | 784 | 752 | 源报告未记录 |
| tenant-admin | runtime | 1280x800 | `tb-side-menu` | 1431 | 623 | 源报告未记录 |
| tenant-admin | runtime | 1280x800 | `div.tb-list-body.content` | 810 | 652 | 源报告未记录 |
| tenant-admin | runtime | 1024x768 | `tb-side-menu` | 1431 | 591 | 源报告未记录 |
| tenant-admin | runtime | 1024x768 | `div.tb-list-body.content` | 974 | 620 | 源报告未记录 |
| tenant-admin | runtime | 768x1024 | `div.tb-list-body.content` | 974 | 892 | 源报告未记录 |
| tenant-admin | overview | 1600x900 | `tb-side-menu` | 1431 | 723 | 源报告未记录 |
| tenant-admin | overview | 1600x900 | `div.tb-list-body.content` | 784 | 752 | 源报告未记录 |
| tenant-admin | overview | 1280x800 | `tb-side-menu` | 1431 | 623 | 源报告未记录 |
| tenant-admin | overview | 1280x800 | `div.tb-list-body.content` | 810 | 652 | 源报告未记录 |
| tenant-admin | overview | 1024x768 | `tb-side-menu` | 1431 | 591 | 源报告未记录 |
| tenant-admin | overview | 1024x768 | `div.tb-list-body.content` | 974 | 620 | 源报告未记录 |
| tenant-admin | overview | 768x1024 | `div.tb-list-body.content` | 974 | 892 | 源报告未记录 |
| customer-user | studio | 1600x900 | `tb-side-menu` | 745 | 723 | 源报告未记录 |
| customer-user | studio | 1280x800 | `tb-side-menu` | 891 | 623 | 源报告未记录 |
| customer-user | studio | 1280x800 | `div.tb-list-body.content` | 817 | 652 | 源报告未记录 |
| customer-user | studio | 1024x768 | `tb-side-menu` | 905 | 591 | 源报告未记录 |
| customer-user | studio | 1024x768 | `div.tb-list-body.content` | 1540 | 574 | 源报告未记录 |
| customer-user | studio | 768x1024 | `div.tb-list-body.content` | 1540 | 892 | 源报告未记录 |
| customer-user | runtime | 1600x900 | `tb-side-menu` | 906 | 723 | 源报告未记录 |
| customer-user | runtime | 1600x900 | `div.tb-list-body.content` | 954 | 752 | 源报告未记录 |
| customer-user | runtime | 1280x800 | `tb-side-menu` | 906 | 623 | 源报告未记录 |
| customer-user | runtime | 1280x800 | `div.tb-list-body.content` | 945 | 652 | 源报告未记录 |
| customer-user | runtime | 1024x768 | `tb-side-menu` | 906 | 591 | 源报告未记录 |
| customer-user | runtime | 1024x768 | `div.tb-list-body.content` | 1540 | 574 | 源报告未记录 |
| customer-user | runtime | 768x1024 | `div.tb-list-body.content` | 1540 | 892 | 源报告未记录 |
| customer-user | overview | 1600x900 | `tb-side-menu` | 906 | 723 | 源报告未记录 |
| customer-user | overview | 1600x900 | `div.tb-list-body.content` | 1037 | 752 | 源报告未记录 |
| customer-user | overview | 1280x800 | `tb-side-menu` | 898 | 623 | 源报告未记录 |
| customer-user | overview | 1280x800 | `div.tb-list-body.content` | 945 | 652 | 源报告未记录 |

- 记录数：38
- 涉及用例：22

## 侧栏实测摘要

- `mat-sidenav` 可见 1 个，`mat-drawer-opened mat-drawer-side`，宽约 216px，判定展开态。
- `tb-side-menu` 可见 1 个，宽约 215px。
- `tb-menu-link` 可见 31 个，`tb-menu-toggle` 可见 8 个。
- `mat-nav-list`、`mat-list-item`、`a.mat-mdc-list-item` 均为 0 个，`role=navigation` 可见 1 个，实际为 `mat-toolbar.tb-side-menu-toolbar`。
- 诊断脚本已停止，不保留为项目文件。

## Wave10 G8 复测索引

- JSON：`qa/acceptance/artifacts/wave10-nyws-20261228-153143/item3-visual-gate.json`
- Markdown：`qa/acceptance/artifacts/wave10-nyws-20261228-153143/item3-visual-gate.md`
- 运行用例：24
- 侧栏真实 DOM：`mat-sidenav` 展开，`tb-side-menu=1`，`tb-menu-link=31`，`tb-menu-toggle=8`，`mat-nav-list=0`，`mat-list-item=0`，`a.mat-mdc-list-item=0`，可见 `role=navigation=1`。
