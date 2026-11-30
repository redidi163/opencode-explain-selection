/**
 * 带外解释：通过当前会话的 LLM 生成解释，不写入会话历史。
 * 运行在 GUI 的 main（Electron 主）进程，避开渲染进程的 CSP / CORS。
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

const SYSTEM_STYLE = `请用简体中文解释下面这段内容。要求：
1. 先一句话概括它是什么/做什么，再分点说明关键内容。
2. 如果是代码：说明用途、逐段讲清逻辑，保留原样的标识符/函数名/参数名，不要改动它们。
3. 如果是文字/短句：解释含义、用法或在当前上下文中的作用。
4. 只输出解释本身，不要写"以下是解释"这类开场白，不要复述原文。
5. 使用简洁的 Markdown（短段落、列表、行内代码）。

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

/** 用当前 session 的模型做一次不落历史的生成 */
export async function explain(
  input: ExplainInput,
  signal: AbortSignal,
  options: { client: any; log?: Log },
): Promise<ExplainOutput> {
  const text = (input.text ?? "").replace(/\r/g, "").trim()
  if (!text) return { text: "", error: "空内容" }

  const { client, log } = options
  if (!client) return { text: "", error: "OpenCode 客户端不可用" }
  if (!input.sessionID) return { text: "", error: "没有活动会话，请先打开一个会话" }

  const timeoutMs = input.timeoutMs ?? 45000
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), timeoutMs)

  let combined: AbortSignal
  if (typeof (AbortSignal as any).any === "function") {
    combined = (AbortSignal as any).any([signal, timeout.signal])
  } else {
    combined = timeout.signal
    signal.addEventListener("abort", () => timeout.abort(), { once: true })
  }

  try {
    log?.("info", "explain: generate", { chars: text.length, sessionID: input.sessionID })
    const result = await client.session.generate(
      { sessionID: input.sessionID, prompt: buildPrompt(text) },
      { signal: combined },
    )
    const raw = typeof result?.text === "string" ? result.text : (result?.data?.text ?? "")
    const cleaned = cleanOutput(raw)
    if (!cleaned) return { text: "", error: "模型返回了空内容" }
    return { text: cleaned }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log?.("warn", "explain: failed", { error: message })
    const aborted = timeout.signal.aborted || /abort/i.test(message)
    return {
      text: "",
      error: aborted
        ? `模型在 ${Math.round(timeoutMs / 1000)} 秒内未返回，可在设置页调大超时后重试`
        : message,
    }
  } finally {
    clearTimeout(timer)
  }
}
