/**
 * 划词解释：优先走无状态生成 experimental.generate.text（不进会话队列、无历史、无工具），
 * 失败再回退 session.generate。运行在 GUI 主进程，避开渲染进程的 CSP / CORS。
 *
 * 实测（2026-11-30）：无状态生成约 3.4s；session.generate 在当前会话忙时约 9.9s
 * 甚至返回空内容，因此无状态路径是主路径。
 */

export interface ExplainInput {
  text: string
  sessionID?: string
  timeoutMs?: number
}

export interface ExplainOutput {
  text: string
  error?: string
}

export type Log = (
  level: "debug" | "info" | "warn" | "error",
  message: string,
  data?: Record<string, unknown>,
) => void

export interface ModelRef {
  providerID: string
  id: string
  variant?: string
}

const SYSTEM_STYLE = `用简体中文简明解释下面这段内容。要求：
1. 代码：说清用途和关键逻辑，保留原样的标识符/函数名/参数名。
2. 文字：解释含义或在上下文中的作用。
3. 先一句话概括，再最多列 3 个要点；不要复述原文，不要写"以下是解释"这类开场白。

内容：
`

export function buildPrompt(text: string): string {
  return `${SYSTEM_STYLE}${text}`
}

export function cleanOutput(output: string): string {
  let text = (output ?? "").trim()
  if (text.startsWith("```") && text.endsWith("```")) {
    text = text.replace(/^```[a-zA-Z]*\r?\n?/, "").replace(/\r?\n?```$/, "").trim()
  }
  text = text.replace(/^(?:以下是解释|解释如下|Explanation|Here is the explanation):\s*\r?\n?/i, "").trim()
  return text
}

function withTimeout(timeoutMs: number): {
  signal: AbortSignal
  abort: () => void
  done: () => void
  timedOut: () => boolean
} {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  return {
    signal: controller.signal,
    abort: () => controller.abort(),
    done: () => clearTimeout(timer),
    timedOut: () => controller.signal.aborted,
  }
}

/** 无状态生成：不挂载会话、不写历史、不排队 */
async function statelessGenerate(
  client: any,
  prompt: string,
  model: ModelRef | undefined,
  signal: AbortSignal,
): Promise<string> {
  const generate = client?.experimental?.generate
  const gen = generate?.text
  if (typeof gen !== "function") throw new Error("当前客户端不支持无状态生成")
  const input: Record<string, unknown> = { prompt }
  if (model) input.model = model
  const result = await gen(input, { signal })
  const raw = typeof result?.text === "string" ? result.text : (result?.data?.text ?? "")
  if (typeof raw !== "string" || !raw.trim()) throw new Error("无状态生成返回空内容")
  return raw
}

/** 回退：借用当前会话模型（会话忙时慢且可能被 abort） */
async function sessionGenerate(
  client: any,
  sessionID: string,
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  const result = await client.session.generate({ sessionID, prompt }, { signal })
  const raw = typeof result?.text === "string" ? result.text : (result?.data?.text ?? "")
  if (typeof raw !== "string" || !raw.trim()) throw new Error("会话生成返回空内容")
  return raw
}

export async function explain(
  input: ExplainInput,
  externalSignal: AbortSignal,
  options: {
    client: any
    log?: Log
    model?: ModelRef
  },
): Promise<ExplainOutput> {
  const text = (input.text ?? "").replace(/\r/g, "").trim()
  if (!text) return { text: "", error: "空内容" }

  const { client, log, model } = options
  if (!client) return { text: "", error: "OpenCode 客户端不可用" }

  const prompt = buildPrompt(text)
  const timeoutMs = input.timeoutMs ?? 15000
  const timeout = withTimeout(timeoutMs)

  let combined: AbortSignal
  if (typeof (AbortSignal as any).any === "function") {
    combined = (AbortSignal as any).any([externalSignal, timeout.signal])
  } else {
    combined = timeout.signal
    externalSignal.addEventListener("abort", () => timeout.abort(), { once: true })
  }

  try {
    log?.("info", "explain: stateless", { chars: text.length, model })
    let raw: string

    // 1) 指定模型（如 NVIDIA）——短超时，失败立刻降级，避免代理断时干等
    if (model) {
      // 用 race 而不是只靠 signal：即便 client 不响应 abort，也能按时降级
      const deadline = Math.min(6000, timeoutMs)
      const t = { id: undefined as ReturnType<typeof setTimeout> | undefined }
      const attempt = statelessGenerate(client, prompt, model, combined).catch((e: unknown) => {
        if (t.id) clearTimeout(t.id)
        throw e
      })
      const timedOut = new Promise<never>((_, reject) => {
        t.id = setTimeout(() => reject(new Error("configured model timeout")), deadline)
      })
      try {
        raw = await Promise.race([attempt, timedOut])
        if (t.id) clearTimeout(t.id)
      } catch (modelError) {
        log?.("warn", "explain: configured model failed, trying server default", {
          error: modelError instanceof Error ? modelError.message : String(modelError),
        })
        // 2) 服务端默认模型（不传 model），共用剩余时间
        raw = await statelessGenerate(client, prompt, undefined, combined)
      }
    } else {
      // 未配置模型：直接用服务端默认
      raw = await statelessGenerate(client, prompt, undefined, combined)
    }

    const cleaned = cleanOutput(raw)
    if (!cleaned) return { text: "", error: "模型返回了空内容" }
    return { text: cleaned }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log?.("warn", "explain: failed", { error: message })
    const aborted = timeout.timedOut() || /abort/i.test(message)
    return {
      text: "",
      error: aborted
        ? `模型在 ${Math.round(timeoutMs / 1000)} 秒内未返回，可在设置页调大超时后重试`
        : message,
    }
  } finally {
    timeout.done()
  }
}
