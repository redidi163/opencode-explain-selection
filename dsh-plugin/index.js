/**
 * dsh-explain-selection — host half.
 *
 * 浏览器半（client.js）捕获划词后 POST 到本模块注册的本地 HTTP route；
 * 这里用当前默认模型走 dsh-llm 的 stream() 做一次带外生成，把纯文本返回。
 * 请求不进会话队列、不写历史、不带工具。
 *
 * 用 HTTP route 而不是自定义 Typert remote：前者是 dsh-notify-me 已在
 * 0.2.1-rc.2 上验证过的模式，后者需要构建管线生成的 spec，手写很容易让
 * client entry 在 web boot 阶段 failed。
 */

const ROUTE = '/__explain-selection/run';
const MAX_CHARS = 4000;
const DEFAULT_TIMEOUT_MS = 20000;

const SYSTEM_STYLE = `用简体中文简明解释下面这段内容。要求：
1. 代码：说清用途和关键逻辑，保留原样的标识符/函数名/参数名。
2. 文字：解释含义或在上下文中的作用。
3. 先一句话概括，再最多列 3 个要点；不要复述原文，不要写"以下是解释"这类开场白。

内容：
`;

function buildPrompt(text) {
  return SYSTEM_STYLE + text;
}

function cleanOutput(output) {
  let text = String(output ?? '').trim();
  if (text.startsWith('```') && text.endsWith('```')) {
    text = text.replace(/^```[a-zA-Z]*\r?\n?/, '').replace(/\r?\n?```$/, '').trim();
  }
  text = text.replace(/^(?:以下是解释|解释如下|Explanation|Here is the explanation)[:：]\s*\r?\n?/i, '').trim();
  return text;
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  try {
    res.statusCode = status;
  } catch { /* some hosts expose a setStatus helper instead */ }
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (typeof res.end === 'function') {
    res.end(payload);
  } else if (typeof res.reply === 'function') {
    res.reply(status, payload);
  } else if (typeof res.write === 'function') {
    res.write(payload);
    res.end();
  }
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (err, value) => {
      if (done) return;
      done = true;
      if (err) reject(err);
      else resolve(value);
    };
    if (req.listeners && req.listeners('data').length === 0 && typeof req.resume !== 'function') {
      // no stream interface; nothing to read
      return finish(null, '');
    }
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        finish(new Error('payload too large'));
        try { req.destroy(); } catch { /* ignore */ }
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(null, Buffer.concat(chunks).toString('utf8')));
    req.on('error', (err) => finish(err));
    if (typeof req.resume === 'function' && (!req.readable || req.readableFlowing === null)) {
      // do not force-resume here; the data listener above already starts flow
    }
  });
}

/**
 * Run one explanation through the host LLM service.
 * Returns { text } or { text: "", error }.
 */
async function generate(ctx, input) {
  const raw = String(input?.text ?? '').replace(/\r/g, '').trim();
  if (!raw) return { text: '', error: '空内容' };
  const text = raw.slice(0, MAX_CHARS);

  const llm = ctx.llm;
  if (!llm || typeof llm.prepareCall !== 'function') {
    return { text: '', error: 'LLM 服务不可用' };
  }

  const selection = ctx.agentDefaultModel && typeof ctx.agentDefaultModel.currentSelection === 'function'
    ? ctx.agentDefaultModel.currentSelection()
    : undefined;

  const provider = (input && input.provider) || (selection && selection.provider);
  const model = (input && input.model) || (selection && selection.model);
  const effort = selection && selection.reasoningEffort;

  const timeoutMs = Math.min(
    Math.max(Number(input?.timeoutMs) || DEFAULT_TIMEOUT_MS, 1000),
    60000,
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let out = '';
  let failed = '';
  try {
    // Use the same prepareCall -> call.stream path as official providers
    // (session-title-llm). The bare llm.stream() shortcut omits `purpose`,
    // which credential-bound adapters such as workbuddy require.
    const base = { provider, model, maxTokens: 4096 };
    if (effort !== undefined && effort !== null && effort !== '') {
      base.reasoningEffort = effort;
    }
    const call = await llm.prepareCall(base, controller.signal);
    const options = {
      ...call.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: buildPrompt(text) }] }],
      purpose: 'explain-selection',
      signal: controller.signal,
    };
    for await (const chunk of call.stream(options)) {
      if (controller.signal.aborted) break;
      if (!chunk || chunk.type !== 'text-delta') continue;
      if (typeof chunk.text === 'string') out += chunk.text;
    }
  } catch (err) {
    failed = err instanceof Error ? err.message : String(err);
  } finally {
    clearTimeout(timer);
  }

  const cleaned = cleanOutput(out);
  if (cleaned) return { text: cleaned };
  return {
    text: '',
    error: failed || (controller.signal.aborted
      ? `模型在 ${Math.round(timeoutMs / 1000)} 秒内未返回，可在设置里调大超时`
      : '模型返回了空内容'),
  };
}

export function apply(ctx) {
  // Inject llm/model on the TOP-LEVEL plugin fiber, the same way official
  // providers (session-title-llm) do. A webServer-fiber llm has no credential
  // binding and its workbuddy adapter fails with "fetch failed".
  ctx.inject(['llm', 'agentDefaultModel'], (hostCtx) => {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () => webCtx.webServer.register({
        kind: 'exact',
        path: ROUTE,
        handler: async (req, res) => {
          if (req.method !== 'POST') {
            send(res, 405, { text: '', error: 'method-not-allowed' });
            return;
          }
          try {
            const body = await readBody(req, MAX_CHARS * 4 + 4096);
            let input;
            try {
              input = JSON.parse(body || '{}');
            } catch {
              send(res, 400, { text: '', error: 'invalid-json' });
              return;
            }
            const result = await generate(hostCtx, input);
            send(res, 200, result);
          } catch (err) {
            send(res, 200, {
              text: '',
              error: err instanceof Error ? err.message : String(err),
            });
          }
        },
      }),
      'dsh-explain-selection: explain route',
    );
  });
  });
}
