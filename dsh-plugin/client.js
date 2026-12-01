/* dsh-explain-selection — browser half (client plugin bundle).
 *
 * 纯 JS 的惰性工厂：window.__ModuleLoader__.load({ id, factory(require) })，
 * 工厂返回 { inject, apply(ctx) }。宿主通过 package.json 的 dsh.client 声明
 * 把本 bundle 扫描进 boot graph。react 来自浏览器模块表（seed）。
 *
 * 划词后 fetch 同源的 /__explain-selection/run，host 半用当前模型做带外生成。
 */
window.__ModuleLoader__.load({
  id: 'dsh-explain-selection',
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    var React = null;
    try { React = require('react') || null; } catch (e) { React = null; }
    var h = React && React.createElement;
    var useState = React && React.useState;

    var ROUTE = '/__explain-selection/run';
    var CLASS = 'dsh-explain-selection-popup';
    var CLEARANCE = 56;
    var DEFAULTS = {
      enabled: true,
      maxChars: 2000,
      timeoutMs: 15000,
      debounceMs: 140,
      maxWidth: 480,
      maxHeight: 420,
      bgColor: 'rgba(18, 24, 33, 0.97)',
      textColor: '#e6edf3',
      accentColor: '#7ee787',
      fontSize: 13,
      borderRadius: 10,
    };

    function isEditable(node) {
      var el = node && (node.nodeType === 1 ? node : node.parentElement);
      if (!el || typeof el.closest !== 'function') return false;
      return !!el.closest('textarea, input, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]');
    }

    function shellStyle(view, s) {
      var style = {
        position: 'fixed',
        left: view.left + 'px',
        zIndex: 2147483000,
        width: s.maxWidth + 'px',
        maxHeight: s.maxHeight + 'px',
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: '9px 12px 10px',
        borderRadius: s.borderRadius + 'px',
        border: '1px solid ' + s.accentColor,
        background: s.bgColor,
        color: s.textColor,
        boxShadow: '0 14px 34px rgba(0,0,0,0.45)',
        fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
        fontSize: s.fontSize + 'px',
        lineHeight: 1.5,
        pointerEvents: 'auto',
        userSelect: 'text',
        cursor: 'default',
      };
      if (view.bottom !== undefined) style.bottom = view.bottom + 'px';
      else style.top = (view.top || 0) + 'px';
      return style;
    }

    function tagStyle(s) {
      return {
        display: 'inline-block',
        fontSize: Math.max(9, s.fontSize - 2.5) + 'px',
        fontWeight: 700,
        letterSpacing: '0.08em',
        padding: '1px 5px',
        borderRadius: '4px',
        background: s.accentColor,
        color: s.bgColor,
        marginBottom: '6px',
      };
    }

    function Inline(props) {
      var parts = String(props.text).split(/(`[^`]+`)/g);
      return parts.map(function (part, i) {
        if (part.startsWith('`') && part.endsWith('`')) {
          return h('code', {
            key: i,
            style: {
              padding: '1px 4px', borderRadius: '4px',
              background: 'rgba(127,127,127,0.18)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            },
          }, part.slice(1, -1));
        }
        return h('span', { key: i }, part);
      });
    }

    function Body(props) {
      var lines = String(props.text).split('\n');
      return lines.map(function (line, i) {
        var bullet = line.match(/^\s*[-*]\s+(.*)$/);
        var numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (bullet) {
          return h('div', { key: i, style: { paddingLeft: '14px', textIndent: '-10px' } },
            '• ', h(Inline, { text: bullet[1] }));
        }
        if (numbered) {
          return h('div', { key: i, style: { paddingLeft: '16px', textIndent: '-14px' } },
            line.trim().slice(0, 2) + ' ', h(Inline, { text: numbered[1] }));
        }
        if (!line.trim()) return h('div', { key: i, style: { height: '5px' } });
        return h('div', { key: i }, h(Inline, { text: line }));
      });
    }

    function Popup(props) {
      var s = props.settings || DEFAULTS;
      var view = props.view;
      var setState = props.setState;
      var copied = !!(props.copied && props.copied.copied);

      var onMouseDown = function (e) {
        props.pin && props.pin();
        if (e && e.stopPropagation) e.stopPropagation();
      };
      var onMouseEnter = function () { props.pin && props.pin(); };
      var onMouseLeave = function () { props.unpin && props.unpin(); };

      var result = view.result;
      var ok = result && !result.error && result.text;

      return h('div', {
        ref: function (el) { props.setRoot && props.setRoot(el); },
        className: CLASS,
        style: shellStyle(view, s),
        onMouseDown: onMouseDown,
        onMouseEnter: onMouseEnter,
        onMouseLeave: onMouseLeave,
      },
        h('span', { style: tagStyle(s) }, 'AI 解释'),
        view.loading
          ? h('div', null, '正在解释…')
          : ok
            ? h('div', {
                onClick: function () {
                  if (!result.text) return;
                  props.copy && props.copy(result.text);
                  setState({ copied: true });
                },
                style: { cursor: 'pointer' },
              },
                h(Body, { text: result.text }),
                h('div', {
                  style: {
                    marginTop: '8px', paddingTop: '5px',
                    borderTop: '1px solid ' + s.accentColor + '55',
                    fontSize: '11px', opacity: 0.8,
                  },
                }, copied ? '已复制' : '点击复制'))
            : h('div', { style: { color: '#f0a35e' } },
                '解释失败：' + ((result && result.error) || '未知错误'))
      );
    }

    var inject = ['slots'];

    function apply(ctx) {
      if (!React || !h || !ctx.slots || typeof ctx.slots.inject !== 'function') return;

      var state = { view: null, pinned: false, seq: 0, controller: null, timer: null, copied: false, rootEl: null };
      var tickSet = null;
      var setState = function (patch) {
        if (patch && typeof patch === 'object') Object.assign(state, patch);
        render();
      };

      // The slot registers a component the host renders. A local useState tick
      // is our re-render trigger whenever the mutable selection state changes.
      var Tick = function () {
        if (useState) {
          var n = useState(0);
          tickSet = n[1];
        }
        if (!state.view) return null;
        return h(Popup, {
          settings: DEFAULTS,
          view: state.view,
          copied: state,
          setState: setState,
          setRoot: function (el) { state.rootEl = el; },
          pin: function () { state.pinned = true; },
          unpin: function () { state.pinned = false; },
          copy: function (text) { ctx.system && ctx.system.copy && ctx.system.copy(text); },
        });
      };
      var render = function () {
        if (typeof tickSet === 'function') tickSet(function (n) { return n + 1; });
      };

      var hide = function () {
        state.seq++;
        if (state.controller) { try { state.controller.abort(); } catch (e) {} }
        state.controller = null;
        state.pinned = false;
        state.copied = false;
        state.view = null;
        render();
      };

      var run = function (text, place) {
        var id = ++state.seq;
        if (state.controller) { try { state.controller.abort(); } catch (e) {} }
        var controller = { aborted: false, abort: function () { this.aborted = true; } };
        state.controller = controller;
        state.copied = false;
        state.view = Object.assign({}, place, { loading: true });
        render();

        var body = JSON.stringify({
          text: text,
          timeoutMs: DEFAULTS.timeoutMs,
        });
        var fetchFn = (typeof window !== 'undefined' && window.fetch)
          ? window.fetch.bind(window)
          : (typeof fetch === 'function' ? fetch : null);
        if (!fetchFn) {
          if (id === state.seq) {
            state.view = Object.assign({}, place, { loading: false, result: { text: '', error: 'fetch 不可用' } });
            render();
          }
          return;
        }
        fetchFn(ROUTE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
        }).then(function (resp) {
          if (!resp || typeof resp.json !== 'function') throw new Error('bad response');
          return resp.json();
        }).then(function (data) {
          if (id !== state.seq) return;
          state.view = Object.assign({}, place, {
            loading: false,
            result: { text: data && data.text ? data.text : '', error: data && data.error ? data.error : undefined },
          });
          render();
        }).catch(function (err) {
          if (id !== state.seq) return;
          state.view = Object.assign({}, place, {
            loading: false,
            result: { text: '', error: err instanceof Error ? err.message : String(err) },
          });
          render();
        });
      };

      var read = function () {
        if (!DEFAULTS.enabled) return;
        var selection = window.getSelection && window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
        var anchor = selection.anchorNode;
        if (state.rootEl && anchor && state.rootEl.contains && state.rootEl.contains(anchor)) return;
        if (isEditable(anchor)) return;
        var raw = selection.toString().replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
        if (raw.length < 2) return;
        var rect = selection.getRangeAt(0).getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) return;
        var text = raw.length > DEFAULTS.maxChars ? raw.slice(0, DEFAULTS.maxChars) : raw;
        var left = Math.min(
          Math.max(8, Math.round(rect.left)),
          Math.max(8, Math.round(window.innerWidth - DEFAULTS.maxWidth - 8)),
        );
        var roomAbove = rect.top > CLEARANCE + 200;
        var place = roomAbove
          ? { text: text, left: left, bottom: Math.round(window.innerHeight - rect.top + CLEARANCE) }
          : { text: text, left: left, top: Math.round(rect.bottom + 12) };
        state.pinned = false;
        run(text, place);
      };

      var onMouseUp = function () {
        if (!DEFAULTS.enabled) return;
        if (state.timer) clearTimeout(state.timer);
        state.timer = setTimeout(read, DEFAULTS.debounceMs);
      };
      var onMouseDown = function (e) {
        var target = e && e.target;
        if (state.rootEl && target && state.rootEl.contains && state.rootEl.contains(target)) return;
        hide();
      };
      var onKeyDown = function (e) {
        if (e && e.key === 'Escape' && state.view) hide();
      };
      var onScrollResize = function () {
        if (state.view && !state.pinned) hide();
      };

      document.addEventListener('mouseup', onMouseUp, true);
      document.addEventListener('mousedown', onMouseDown, true);
      document.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('scroll', onScrollResize, true);
      window.addEventListener('resize', onScrollResize, true);

      var disposeSlot = ctx.slots.inject('shell.overlay', function () {
        return ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-explain-selection',
          order: 9000,
        }, Tick || function () { return null; });
      });

      ctx.effect(function () {
        return function () {
          document.removeEventListener('mouseup', onMouseUp, true);
          document.removeEventListener('mousedown', onMouseDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('scroll', onScrollResize, true);
          window.removeEventListener('resize', onScrollResize, true);
          if (state.timer) clearTimeout(state.timer);
          if (state.controller) { try { state.controller.abort(); } catch (e) {} }
          if (disposeSlot && typeof disposeSlot === 'function') disposeSlot();
        };
      }, 'dsh-explain-selection: listeners');
    }

    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  },
});
