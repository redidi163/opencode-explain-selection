import { Show, createSignal, onCleanup, onMount } from "solid-js"
import { Portal } from "solid-js/web"
import type { ExplainOutput } from "./contract"
import type { Settings } from "./settings"

interface View {
  text: string
  left: number
  bottom?: number
  top?: number
  loading: boolean
  result?: ExplainOutput
}

const CLASS = "explain-selection-popup"
const CLEARANCE = 56

function isEditable(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement
  if (!el) return false
  return !!el.closest(
    'textarea, input, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
  )
}

function shellStyle(view: View, s: Settings): Record<string, string> {
  return {
    position: "fixed",
    left: `${view.left}px`,
    ...(view.bottom !== undefined ? { bottom: `${view.bottom}px` } : { top: `${view.top ?? 0}px` }),
    "z-index": "2147483000",
    width: `${s.maxWidth}px`,
    "max-height": `${s.maxHeight}px`,
    "overflow-y": "auto",
    "box-sizing": "border-box",
    padding: "9px 12px 10px",
    "border-radius": `${s.borderRadius}px`,
    border: `1px solid ${s.accentColor}`,
    background: s.bgColor,
    color: s.textColor,
    "box-shadow": "0 14px 34px rgba(0,0,0,0.45)",
    "font-family": "ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
    "font-size": `${s.fontSize}px`,
    "line-height": "1.5",
    "pointer-events": "auto",
    "user-select": "text",
    cursor: "default",
  }
}

function tagStyle(s: Settings): Record<string, string> {
  return {
    display: "inline-block",
    "font-size": `${Math.max(9, s.fontSize - 2.5)}px`,
    "font-weight": "700",
    "letter-spacing": "0.08em",
    padding: "1px 5px",
    "border-radius": "4px",
    background: s.accentColor,
    color: s.bgColor,
    "margin-bottom": "6px",
  }
}

/** 极简 Markdown 渲染：行内代码、列表、段落，不引入依赖 */
function Inline(props: { text: string; s: Settings }) {
  const parts = () => props.text.split(/(`[^`]+`)/g)
  return (
    <>
      {parts().map((part) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <code
            style={{
              padding: "1px 4px",
              "border-radius": "4px",
              background: "rgba(127,127,127,0.18)",
              "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          <span>{part}</span>
        ),
      )}
    </>
  )
}

function Body(props: { text: string; s: Settings }) {
  const lines = () => props.text.split("\n")
  return (
    <>
      {lines().map((line) => {
        const bullet = line.match(/^\s*[-*]\s+(.*)$/)
        const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
        if (bullet) {
          return (
            <div style={{ "padding-left": "14px", "text-indent": "-10px" }}>
              • <Inline text={bullet[1]} s={props.s} />
            </div>
          )
        }
        if (numbered) {
          return (
            <div style={{ "padding-left": "16px", "text-indent": "-14px" }}>
              {line.trim().slice(0, 2)} <Inline text={numbered[1]} s={props.s} />
            </div>
          )
        }
        if (!line.trim()) return <div style={{ height: "5px" }} />
        return (
          <div>
            <Inline text={line} s={props.s} />
          </div>
        )
      })}
    </>
  )
}

export function SelectionPopup(props: {
  settings: () => Settings
  explain(input: {
    text: string
    sessionID?: string
    timeoutMs?: number
    modelProvider?: string
    modelID?: string
    modelVariant?: string
  }): Promise<ExplainOutput>
  copy(text: string): void
  currentSessionId?(): string | undefined
}) {
  const [view, setView] = createSignal<View | null>(null)
  const [copied, setCopied] = createSignal(false)
  let root: HTMLDivElement | undefined
  let pinned = false
  let seq = 0
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const cfg = () => props.settings()

  const hide = () => {
    seq++
    controller?.abort()
    controller = undefined
    pinned = false
    setCopied(false)
    setView(null)
  }

  const run = async (
    text: string,
    place: Omit<View, "loading" | "result">,
  ) => {
    const id = ++seq
    controller?.abort()
    const local = new AbortController()
    controller = local
    setCopied(false)
    setView({ ...place, loading: true })

    try {
      const result = await props.explain({
        text,
        sessionID: props.currentSessionId?.(),
        timeoutMs: cfg().timeoutMs,
        modelProvider: cfg().modelProvider,
        modelID: cfg().modelID,
        modelVariant: cfg().modelVariant,
      })
      if (id !== seq) return
      setView({ ...place, loading: false, result })
    } catch (error) {
      if (id !== seq) return
      setView({
        ...place,
        loading: false,
        result: { text: "", error: error instanceof Error ? error.message : String(error) },
      })
    }
  }

  const read = () => {
    const s = cfg()
    if (!s.enabled) return
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return
    if (root && selection.anchorNode && root.contains(selection.anchorNode)) return
    if (isEditable(selection.anchorNode)) return

    const raw = selection
      .toString()
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .trim()
    if (raw.length < 2) return

    const rect = selection.getRangeAt(0).getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) return

    const text = raw.length > s.maxChars ? raw.slice(0, s.maxChars) : raw
    const left = Math.min(
      Math.max(8, Math.round(rect.left)),
      Math.max(8, Math.round(window.innerWidth - s.maxWidth - 8)),
    )
    const roomAbove = rect.top > CLEARANCE + 200
    const place = roomAbove
      ? { text, left, bottom: Math.round(window.innerHeight - rect.top + CLEARANCE) }
      : { text, left, top: Math.round(rect.bottom + 12) }

    pinned = false
    void run(text, place)
  }

  const onMouseUp = () => {
    if (!cfg().enabled) return
    clearTimeout(timer)
    timer = setTimeout(read, cfg().debounceMs)
  }
  const onMouseDown = (event: MouseEvent) => {
    if (root && event.target instanceof Node && root.contains(event.target)) return
    hide()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && view()) hide()
  }
  const onScrollResize = () => {
    if (view() && !pinned) hide()
  }

  onMount(() => {
    document.addEventListener("mouseup", onMouseUp, true)
    document.addEventListener("mousedown", onMouseDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("scroll", onScrollResize, true)
    window.addEventListener("resize", onScrollResize, true)
  })
  onCleanup(() => {
    document.removeEventListener("mouseup", onMouseUp, true)
    document.removeEventListener("mousedown", onMouseDown, true)
    document.removeEventListener("keydown", onKeyDown, true)
    window.removeEventListener("scroll", onScrollResize, true)
    window.removeEventListener("resize", onScrollResize, true)
    clearTimeout(timer)
    controller?.abort()
  })

  return (
    <Show when={view()}>
      {(shown) => {
        const s = cfg()
        const result = () => shown().result
        return (
          <Portal>
            <div
              ref={(el) => (root = el)}
              class={CLASS}
              style={shellStyle(shown(), s)}
              onMouseDown={(e) => {
                pinned = true
                e.stopPropagation()
              }}
              onMouseEnter={() => (pinned = true)}
              onMouseLeave={() => (pinned = false)}
            >
              <span style={tagStyle(s)}>AI 解释</span>
              <Show when={!shown().loading} fallback={<div>正在解释…</div>}>
                <Show
                  when={result() && !result()!.error}
                  fallback={
                    <div style={{ color: "#f0a35e" }}>
                      解释失败：{result()?.error ?? "未知错误"}
                    </div>
                  }
                >
                  <div onClick={() => {
                    if (!result()?.text) return
                    props.copy(result()!.text)
                    setCopied(true)
                  }} style={{ cursor: "pointer" }}>
                    <Body text={result()!.text} s={s} />
                    <div style={{ "margin-top": "8px", "padding-top": "5px", "border-top": `1px solid ${s.accentColor}55`, "font-size": "11px", opacity: 0.8 }}>
                      {copied() ? "已复制" : "点击复制"}
                    </div>
                  </div>
                </Show>
              </Show>
            </div>
          </Portal>
        )
      }}
    </Show>
  )
}
