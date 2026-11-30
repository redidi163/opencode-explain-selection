/**
 * 服务端部分：只携带插件 id。解释运行在 GUI 主进程。
 */
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "explain-selection",
  setup() {},
})
