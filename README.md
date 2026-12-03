# opencode-explain-selection

OpenCode Desktop 划词 AI 解释浮窗插件。鼠标选中一段文字（代码或短句），文字上方自动浮出中文解释，走当前会话的 LLM 带外生成，**不写入会话历史**。

## 功能

- 选中即触发，140ms 防抖，浮窗智能定位（优先选区上方，避开原生 Quote 工具栏）。
- 走**无状态生成** `experimental.generate.text`（不进会话队列、不写历史、无工具），失败才回退会话生成。默认模型 `nvidia/nemotron-3.5-super-vl-120b-a12b` + `none` 档（关闭 thinking，2026-12-04 实测 `reasoning_effort=none` 返回纯答案、无 reasoning_content，~0.8s），可在设置页改 Provider / Model ID / 推理档位。NVIDIA 直连可达（2026-12-04 已删除死代理 7897 的用户环境变量），异常时 6s 后自动降级到服务端默认模型。
- 结果支持极简 Markdown（行内代码、列表、段落），点击即可复制。
- Esc / 点击别处 / 滚动关闭；鼠标移入浮窗可固定以便复制。
- 设置页在 `Settings > Extensions > explain`，可开关、调字符上限、超时。

## 安装

在 `~/.config/opencode/opencode.json` 的 `plugins` 数组加入：

```jsonc
{
  "plugins": [
    "D:/githubitem/opencode-explain-selection"
  ]
}
```

然后重启 OpenCode Desktop（GUI 插件只在窗口启动时加载）。

## 构建

本机 npm 可用：`npm install && npm run build`。

- `npm run build` → 由 `@opencode/plugin/gui/vite` 生成 `dist/gui-experimental.cjs`。
- `npm run watch` → 改动后自动重建并热重载 GUI。

`package.json` 的 `exports["./gui-experimental"]` 指向上述产物。

## 工作链路

```
鼠标选中 → SelectionPopup (窗口进程, DOM)
        → Ipc Explain.run → main 进程
        → client.experimental.generate.text({ prompt, model })  // 无状态，不落历史
        → 失败回退 client.session.generate({ sessionID, prompt })
        → 浮窗渲染结果
```

## 说明

- 依赖 OpenCode Desktop v2.2.0+，GUI 插件 API 为实验性。
- 需要至少存在一个活动会话（解释借用它的模型）；没有会话时浮窗会提示先打开会话。
- 浮窗样式为内置深色主题，尚未做主题跟随。
