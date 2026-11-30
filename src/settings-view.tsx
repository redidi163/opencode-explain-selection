import { SettingsPage } from "@opencode/plugin/gui"
import { DEFAULTS, type Settings } from "./settings"

/** 通过 ctx.add 注册设置页 */
export function registerSettingsPage(ctx: any) {
  const store = ctx.stores.settings
  const ui = ctx.ui

  const update = (patch: Partial<Settings>) => {
    store.update((draft: any) => {
      Object.assign(draft, patch)
      return undefined
    })
  }

  const View = () => {
    const s = () => ({ ...DEFAULTS, ...(store.value as Partial<Settings>) })
    return (
      <ui.SettingsLayout title="划词 AI 解释" description="选中文字后浮窗显示中文解释，不写入会话历史">
        <ui.SettingsSection title="通用">
          <ui.SettingsRow id="enabled" title="启用划词浮窗" description="关闭后鼠标划词不再触发">
            <ui.Switch
              label="启用"
              checked={s().enabled}
              onChange={(v: boolean) => update({ enabled: v })}
            />
          </ui.SettingsRow>
          <ui.SettingsRow id="maxChars" title="最大字符数" description="超出部分会被截断后发送">
            <input
              type="number"
              min={100}
              max={20000}
              value={s().maxChars}
              onInput={(e) => update({ maxChars: Number((e.target as HTMLInputElement).value) || 2000 })}
            />
          </ui.SettingsRow>
          <ui.SettingsRow id="timeoutMs" title="超时（毫秒）" description="模型超过该时间未返回则显示错误">
            <input
              type="number"
              min={1000}
              step={1000}
              value={s().timeoutMs}
              onInput={(e) => update({ timeoutMs: Number((e.target as HTMLInputElement).value) || 15000 })}
            />
          </ui.SettingsRow>
        </ui.SettingsSection>
        <ui.SettingsSection title="模型">
          <ui.SettingsRow id="modelProvider" title="Provider ID" description="留空则用服务端默认模型">
            <input
              type="text"
              value={s().modelProvider}
              onInput={(e) => update({ modelProvider: (e.target as HTMLInputElement).value })}
            />
          </ui.SettingsRow>
          <ui.SettingsRow id="modelID" title="Model ID" description="例如 nvidia/nemotron-3.5-super-vl-120b-a12b">
            <input
              type="text"
              value={s().modelID}
              onInput={(e) => update({ modelID: (e.target as HTMLInputElement).value })}
            />
          </ui.SettingsRow>
          <ui.SettingsRow id="modelVariant" title="推理档位" description="NVIDIA 用 none / thinking；workbuddy 用 low / medium / high">
            <input
              type="text"
              value={s().modelVariant}
              onInput={(e) => update({ modelVariant: (e.target as HTMLInputElement).value })}
            />
          </ui.SettingsRow>
        </ui.SettingsSection>
      </ui.SettingsLayout>
    )
  }

  ctx.add(SettingsPage, {
    id: "explain",
    get title() {
      return "划词 AI 解释"
    },
    render: () => <View />,
  })
}
