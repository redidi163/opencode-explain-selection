import { Schema } from "effect"

export const SettingsSchema = Schema.Struct({
  enabled: Schema.optional(Schema.Boolean),
  maxChars: Schema.optional(Schema.Number),
  timeoutMs: Schema.optional(Schema.Number),
  debounceMs: Schema.optional(Schema.Number),
  maxWidth: Schema.optional(Schema.Number),
  maxHeight: Schema.optional(Schema.Number),
  bgColor: Schema.optional(Schema.String),
  textColor: Schema.optional(Schema.String),
  accentColor: Schema.optional(Schema.String),
  fontSize: Schema.optional(Schema.Number),
  borderRadius: Schema.optional(Schema.Number),
  modelProvider: Schema.optional(Schema.String),
  modelID: Schema.optional(Schema.String),
  modelVariant: Schema.optional(Schema.String),
})

export interface Settings {
  enabled: boolean
  maxChars: number
  timeoutMs: number
  debounceMs: number
  maxWidth: number
  maxHeight: number
  bgColor: string
  textColor: string
  accentColor: string
  fontSize: number
  borderRadius: number
  modelProvider: string
  modelID: string
  modelVariant: string
}

export const DEFAULTS: Settings = {
  enabled: true,
  maxChars: 2000,
  timeoutMs: 15000,
  debounceMs: 140,
  maxWidth: 480,
  maxHeight: 420,
  bgColor: "rgba(18, 24, 33, 0.97)",
  textColor: "#e6edf3",
  accentColor: "#7ee787",
  fontSize: 13,
  borderRadius: 10,
  // 默认走 NVIDIA nemotron-3.5-super-vl-120b-a12b，none 档关闭 thinking。
  // 直连可达（2026-12-04 实测 reasoning_effort=none 返回纯答案、无 reasoning_content，~0.8s）。
  // 代理断时 explain 会在 6s 后自动降级到服务端默认模型，不会卡死。
  modelProvider: "nvidia",
  modelID: "nvidia/nemotron-3.5-super-vl-120b-a12b",
  modelVariant: "none",
}

export function resolve(value: Partial<Settings> | undefined): Settings {
  return { ...DEFAULTS, ...(value ?? {}) }
}
