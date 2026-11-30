import { Slot, Store, Plugin } from "@opencode/plugin/gui"
import { Explain } from "./contract"
import { SelectionPopup } from "./popup"
import { DEFAULTS, SettingsSchema, type Settings } from "./settings"
import { registerSettingsPage } from "./settings-view"
import { explain } from "./explainer"

export default Plugin.define({
  stores: {
    settings: Store.global(SettingsSchema, DEFAULTS),
  },
  setup(ctx: any) {
    const client = ctx.main(Explain)

    ctx.add(Slot, {
      at: "window.bottom",
      render: () => (
        <SelectionPopup
          settings={() => ({ ...DEFAULTS, ...(ctx.stores.settings.value as Partial<Settings>) })}
          explain={(input) => client.run(input)}
          copy={(text) => void ctx.system.copy(text)}
          currentSessionId={() => ctx.sessions.current()?.id}
        />
      ),
    })

    registerSettingsPage(ctx)
  },
  main(ctx: any) {
    ctx.log.write("info", "explain-selection main ready")
    ctx.provide(Explain, {
      run: (input: any, caller: any) =>
        explain(
          {
            text: input.text,
            sessionID: input.sessionID,
            timeoutMs: input.timeoutMs,
          },
          caller.signal,
          {
            client: ctx.client,
            model:
              input.modelProvider && input.modelID
                ? {
                    providerID: input.modelProvider,
                    id: input.modelID,
                    ...(input.modelVariant ? { variant: input.modelVariant } : {}),
                  }
                : undefined,
            log: (level, message, data) =>
              data ? ctx.log.write(level, message, data) : ctx.log.write(level, message),
          },
        ),
    })
  },
})
