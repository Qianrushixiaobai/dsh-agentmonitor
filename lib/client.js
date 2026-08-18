/**
 * dsh-agentmonitor — browser half (ModuleLoader bundle).
 *
 * Mounts a sidebar「监控台」entry and a center overlay that hosts the
 * AgentMonitor dashboard in an iframe pointed at the host-served `/agentmonitor/`
 * route. Purely DOM based (no React), so it stays dependency-light and cannot
 * crash the renderer through a missing package.
 *
 * Bundle shape mirrors the shipped @linxin666 plugins: wrapped in
 * window.__ModuleLoader__.load() and exporting { apply, inject }.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agentmonitor',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })
    require('@deepseek-ai/dsh-client-runtime/client')

    // ---- constants -------------------------------------------------------
    const NS = 'agentmonitor'
    const ACTIVE_ATTR = 'data-dsh-agentmonitor-active'
    // dsh-ssh / task-board use the same collision token pattern so only one
    // center takeover shows at a time.
    const COLLISION = 'html[data-dsh-ssh-active],html[data-dsh-taskboard-active]'
    const CONVERSATION_SELECTOR = '[data-pane="conversation"]'
    const SIDEBAR_SELECTOR = '[data-pane="sidebar"], [class*="sidebarCol"]'
    const SIDEBAR_ROW_SELECTOR =
      '[class*="sessionRow"], [class*="projectRow"], [class*="searchResultRow"], [class*="searchResultWorkspace"], [class*="newSession"]'
    const IFACE_SRC = '/agentmonitor/'

    // ---- css -------------------------------------------------------------
    var css = (
      '[data-pane=conversation]{position:relative}' +
      '[data-dsh-agentmonitor-view]{z-index:60;background:var(--dsw-alias-bg-base);display:none;position:absolute;inset:0}' +
      'html[data-dsh-agentmonitor-active]:not([data-dsh-ssh-active]):not([data-dsh-taskboard-active]) [data-dsh-agentmonitor-view]{display:block}' +
      'html[data-dsh-agentmonitor-active]:not([data-dsh-ssh-active]):not([data-dsh-taskboard-active]) [data-pane=conversation]>:not([data-dsh-agentmonitor-view]),' +
      'html[data-dsh-agentmonitor-active]:not([data-dsh-ssh-active]):not([data-dsh-taskboard-active]) [class*=centerCol]>:not([data-dsh-agentmonitor-view]){display:none!important}' +
      '._dsha_entry{width:100%;height:32px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;background:transparent;border:none;border-radius:8px;align-items:center;gap:8px;padding:0 12px;font-size:13px;display:flex}' +
      '._dsha_entry:hover{background:var(--dsw-specific-sidebar-nav-item-hover);color:var(--dsw-alias-label-primary)}' +
      '._dsha_entry[data-active]{background:var(--dsw-specific-sidebar-nav-item-active);color:var(--dsw-alias-label-primary);font-weight:600}' +
      '._dsha_entryIcon{flex:none;justify-content:center;align-items:center;display:inline-flex}' +
      '._dsha_entryLabel{text-overflow:ellipsis;overflow:hidden}' +
      '[data-dsh-frame][data-sidebar-collapsed] ._dsha_entry{justify-content:center;width:100%;padding:0}' +
      '[data-dsh-frame][data-sidebar-collapsed] ._dsha_entryLabel{display:none}' +
      '._dsha_view{width:100%;height:100%;border:0;display:flex}' +
      '._dsha_load{flex:1;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary);font-size:13px;display:flex}'
    )

    var styleEl = null
    function ensureStyle() {
      if (styleEl !== null && styleEl.isConnected) return
      styleEl = document.createElement('style')
      styleEl.textContent = css
      document.head.appendChild(styleEl)
    }

    // ---- state -----------------------------------------------------------
    var controller = null
    var controllerApi = {
      setActive(active) {
        if (active) document.documentElement.setAttribute(ACTIVE_ATTR, '')
        else document.documentElement.removeAttribute(ACTIVE_ATTR)
      },
      isActive() {
        return document.documentElement.hasAttribute(ACTIVE_ATTR)
      },
    }
    // ---- sidebar entry ----------------------------------------------------
    // Mirror the proven dsh-ssh placement: the sidebar is React-slot-rendered;
    // a raw node must be inserted into the NAV CONTAINER (the parent of the
    // logo/New-Session row), just after the New Session button, and re-placed
    // with a double MutationObserver so React re-renders never leave it gone.
    function sidebarRoot() {
      const column = document.querySelector('[data-pane="sidebar"], [class*="sidebarCol"]')
      if (column === null || column === undefined) return undefined
      const logo = column.querySelector('[class*="logoRow"]')
      if (logo !== null && logo !== undefined) return logo.parentElement
      const first = column.firstElementChild
      return first !== null && first !== undefined ? first : undefined
    }

    /** The New Session button inside a nav container (nested or direct). */
    function newSessionButton(root) {
      const nested = root.querySelector('button[class*="newSession"]')
      if (nested !== null) return nested
      for (const child of root.children) if (child.tagName === 'BUTTON') return child
    }

    function buildEntry(api) {
      ensureStyle()
      var entry = document.createElement('button')
      entry.type = 'button'
      entry.className = '_dsha_entry'
      entry.setAttribute('data-entry', 'agentmonitor')
      entry.innerHTML =
        '<span class="_dsha_entryIcon">📊</span><span class="_dsha_entryLabel">监控台</span>'
      entry.addEventListener('click', function (ev) {
        ev.stopPropagation()
        var active = !api.isActive()
        api.setActive(active)
        entry.setAttribute('data-active', String(active))
        if (active) {
          refreshIframe()
          document.documentElement.removeAttribute('data-dsh-ssh-active')
          document.documentElement.removeAttribute('data-dsh-taskboard-active')
        }
      })
      return entry
    }

    /** Locate one stray duplicate agentmonitor node (not the managed one). Assumes
     * `entry` in scope — used only inside mountSidebarEntry. */
    function mountSidebarEntry(api) {
      var entry = buildEntry(api)
      var root = undefined
      var rootObserver = undefined
      var lock = false
      var pending = false

      function findStray() {
        var all = document.querySelectorAll('[data-entry="agentmonitor"]')
        for (var i = 0; i < all.length; i++) if (all[i] !== entry) return all[i]
        return undefined
      }

      /** Insert the managed entry just after the New Session row; returns true only
       * when it mutated the DOM (so callers can avoid re-observers / loops). */
      function placeEntry(root) {
        var button = newSessionButton(root)
        if (button === undefined) return false
        if (entry.parentElement === root) return false // already in the right container
        var row = button.closest('[class*="logoRow"]')
        var base = row !== null && row.parentElement === root ? row : button
        var family = Array.from(root.children).filter(function (el) {
          return el instanceof HTMLElement
            && el.matches('[data-dsh-ssh-entry], [data-dsh-taskboard-entry], [data-entry="agentmonitor"]')
        })
        var anchor = family.length > 0 ? family[family.length - 1].nextElementSibling : base.nextElementSibling
        root.insertBefore(entry, anchor)
        return true
      }

      // One microtask-debounced pass per event-loop task. MutationObserver
      // callbacks fire on EVERY mutation; without collapsing them, our own
      // insert/remove re-triggers the observer and cascades into a livelock
      // that freezes the UI (the reported "卡死").
      function schedule() {
        if (pending) return
        pending = true
        queueMicrotask(function () { pending = false; run() })
      }
      function run() {
        if (lock) return
        lock = true
        try {
          if (root === undefined || !root.isConnected) {
            root = sidebarRoot()
            if (root === undefined) return
            if (rootObserver !== undefined) rootObserver.disconnect()
          }
          if (rootObserver === undefined) {
            rootObserver = new MutationObserver(schedule)
            rootObserver.observe(root, { childList: true, subtree: true })
          }
          // Place our entry if missing/misplaced (returns false when no DOM change).
          placeEntry(root)
          // Remove one stray duplicate per pass (converges; avoids multi-remove loops).
          var stray = findStray()
          if (stray !== undefined) { try { stray.remove() } catch {} }
        } finally { lock = false }
      }
      // Initial attempt; if the shell hasn't rendered the sidebar yet, retry on a
      // short timer (stops once the observer is live — a bounded, not perpetual poll).
      var bootTimer = setInterval(function () {
        if (rootObserver !== undefined) { clearInterval(bootTimer); return }
        schedule()
      }, 300)

      function onClickDoc(ev) {
        if (!(entry && document.body.contains(entry))) return
        var t = ev.target
        if (t && t.closest && entry.contains(t)) return
        if (t && t.closest && t.closest('[data-pane="sidebar"], [class*="sidebarCol"]') !== null) {
          api.setActive(false)
        }
      }
      schedule()
      document.addEventListener('click', onClickDoc, true)
      return function () {
        if (bootTimer !== undefined) clearInterval(bootTimer)
        if (rootObserver !== undefined) try { rootObserver.disconnect() } catch {}
        document.removeEventListener('click', onClickDoc, true)
        if (entry && document.body.contains(entry)) entry.remove()
      }
    }

    // ---- center view -----------------------------------------------------
    var iframeEl = undefined

    function refreshIframe() {
      if (iframeEl === undefined || !iframeEl.isConnected) return
      iframeEl.src = IFACE_SRC + '?t=' + Date.now()
    }

    /**
     * Ensure the center overlay exists and is attached to the LIVE conversation
     * column. Re-queries the host every call so a React re-render that rebuilds
     * the column (which would wipe a stale appended node) is re-armed. Returns
     * true once the view is present and connected.
     */
    function ensureView() {
      ensureStyle()
      var existing = document.querySelector('[data-dsh-agentmonitor-view]')
      if (existing && existing.isConnected) return true
      var host = document.querySelector(CONVERSATION_SELECTOR) || document.querySelector('[class*=centerCol]')
      if (!host) return false
      // Destroy any detached stale view first (only if it was ours).
      if (existing) { try { existing.remove() } catch {} }
      viewEl = document.createElement('div')
      viewEl.setAttribute('data-dsh-agentmonitor-view', '')
      var load = document.createElement('div')
      load.className = '_dsha_load'
      load.textContent = '监控台加载中…'
      iframeEl = document.createElement('iframe')
      iframeEl.className = '_dsha_view'
      iframeEl.src = IFACE_SRC
      iframeEl.setAttribute('title', 'AgentMonitor 监控台')
      viewEl.appendChild(load)
      viewEl.appendChild(iframeEl)
      iframeEl.addEventListener('load', () => {
        if (load.isConnected) load.remove()
      })
      host.appendChild(viewEl)
      return true
    }

    var viewEl = undefined

    // ---- plugin body -----------------------------------------------------
    /** Services required: none. An empty inject means the fiber activates
     * immediately (nothing to wait on), so `apply` runs and mounts the DOM
     * regardless of service availability or wiring. Pure DOM — no React, no
     * slot/locale service dependency. */
    const inject = []

    function apply(ctx) {
      // One install per page, keyed on window: bundle re-materializations after
      // plugin re-activation / HMR must NOT add a second entry/observer — that is
      // what made「监控台」 accumulate periodically. The first install owns the
      // entry + observers for the page's whole lifetime.
      if (window.__amMonitorWired) {
        // Already wired this page. If for some reason the single entry vanished
        // AND no live observer re-created it, re-install — otherwise do nothing.
        // The re-install uses the same window guard so it can't duplicate.
        if (!document.querySelector('[data-entry="agentmonitor"]')) {
          mountSidebarEntry(controllerApi)
        }
        return
      }
      // Sidebar entry: created once, self-heals (observers last page lifetime).
      mountSidebarEntry(controllerApi)
      window.__amMonitorWired = true
      // Center view: keep a dedicated self-heal loop so it mounts even if the
      // conversation column appears later (apply-time early return) and
      // re-attaches if a React re-render rebuilt the column.
      var viewTimer = setInterval(function () {
        try { ensureView() } catch (error) {
          // eslint-disable-next-line no-console
          console.error('[dsh-agentmonitor] ensureView failed:', error)
        }
      }, 800)
      ensureView() // immediate attempt
      if (ctx && typeof ctx.effect === 'function') {
        ctx.effect(function () { return function () { clearInterval(viewTimer) } }, 'dsh-agentmonitor: view')
      }
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
