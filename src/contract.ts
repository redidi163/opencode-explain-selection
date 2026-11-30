import { Schema } from "effect"
import { Ipc } from "@opencode/plugin/gui"

/** 窗口进程把选区文本交给主进程，主进程用会话模型生成解释。 */
export const Explain = Ipc.define({
  id: "explain-selection.explain",
  methods: {
    run: {
      input: Schema.Struct({
        text: Schema.String,
        sessionID: Schema.optional(Schema.String),
        timeoutMs: Schema.optional(Schema.Number),
        modelProvider: Schema.optional(Schema.String),
        modelID: Schema.optional(Schema.String),
        modelVariant: Schema.optional(Schema.String),
      }),
      output: Schema.Struct({
        text: Schema.String,
        error: Schema.optional(Schema.String),
      }),
    },
  },
})

export type ExplainInput = typeof Explain.spec.methods.run.input.Type
export type ExplainOutput = typeof Explain.spec.methods.run.output.Type
