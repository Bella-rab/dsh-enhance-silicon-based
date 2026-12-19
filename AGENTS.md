# 硅基插件开发约定

## DSH 硅基配置

修改配置项前，先读 [配置接入指南](docs/settings.md) 和 `packages/settings-silicon-based/src/page.js`。所有设置页的视觉与交互以当前安装的 DSH 原生设置为准。

- 只有 `settings-silicon-based` 绘制整个「DSH 硅基配置」页面，包括标签、分组、行布局、开关、菜单、说明和交互状态。其他插件仅注册字段、本地化纯文本、状态源和写入回调。
- 使用可选的 `siliconSettings` 服务。通过 `registerGeneralSection` 或 `registerTab` 注册 `store` 和 `rows`，宿主配置开关可使用 `form` 和 `switches`。订阅、React Hook 和控件渲染均由配置插件执行。
- 业务插件禁止向配置页传递 `Content`、组件、渲染函数、样式或类名，禁止注入设置 CSS、覆盖 `.sbc-*` 或复制控件。新增控件先在配置插件实现并补充接入指南和测试。不得恢复旧的自绘入口。
- 对照 DSH 同类控件，使用宿主主题变量。不要导入 DSH 私有客户端组件或依赖构建生成的类名。业务插件在设置页以外的界面仍由自身维护。
- 改动客户端源码后运行 `npm run build` 和 `npm test`，保留更新的 `client.js`。核对浅色、深色、窄屏和键盘操作，无法实测时说明验证范围。
