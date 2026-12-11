// ==UserScript==
// @name         YouTube A-B Repeat
// @namespace    yt-ab-repeat-tm
// @version      1.2.2
// @description  A-B repeat on YouTube with an overlay where you can type A/B times.
// @author       MiloszBoghe
// @homepageURL  https://github.com/MiloszBoghe/tampermonkey-scripts
// @supportURL   https://github.com/MiloszBoghe/tampermonkey-scripts/issues
// @match        https://www.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// ==/UserScript==

(function () {
  "use strict";

  async function main() {
    // ---------------- Config ----------------
    const EPSILON = 0.05;
    const DEFAULT_VISIBLE = false;

    // keys ignored while typing
    const KEY_SET_A = "a";
    const KEY_SET_B = "b";
    const KEY_TOGGLE_LOOP = "l";
    const KEY_RESET = "r";
    const KEY_TOGGLE_PANEL = "L"; // Shift+L

    // ---------------- Helpers ----------------
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function videoId() {
      const v = new URL(location.href).searchParams.get("v");
      return v || "no-video";
    }

    function keyForCurrentVideo() {
      return `yt_ab_repeat::${location.hostname}::${videoId()}`;
    }

    async function loadState() {
      const base = keyForCurrentVideo();
      return {
        A: Number(await GM_getValue(`${base}::A`, NaN)),
        B: Number(await GM_getValue(`${base}::B`, NaN)),
        loop: (await GM_getValue(`${base}::loop`, false)) === true,
        visible: (await GM_getValue(`${base}::visible`, DEFAULT_VISIBLE)) === true,
      };
    }

    async function saveState() {
      const base = keyForCurrentVideo();
      await GM_setValue(`${base}::A`, state.A);
      await GM_setValue(`${base}::B`, state.B);
      await GM_setValue(`${base}::loop`, state.loop);
      await GM_setValue(`${base}::visible`, state.visible);
    }

    function parseTime(str) {
      const s = String(str).trim();
      if (!s) return NaN;
      if (/^\d+(\.\d+)?$/.test(s)) return Number(s);

      const parts = s.split(":").map((p) => p.trim());
      if (parts.length < 2 || parts.length > 3) return NaN;

      const last = parts[parts.length - 1];
      if (!/^\d+(\.\d+)?$/.test(last)) return NaN;

      for (let i = 0; i < parts.length - 1; i++) {
        if (!/^\d+$/.test(parts[i])) return NaN;
      }

      let sec = Number(last);
      if (parts.length === 2) {
        sec += Number(parts[0]) * 60;
      } else {
        sec += Number(parts[1]) * 60 + Number(parts[0]) * 3600;
      }

      return sec;
    }

    function fmtTime(t) {
      if (!Number.isFinite(t)) return "";

      const total = Math.max(0, t);
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;

      if (h > 0) {
        return `${h}:${String(m).padStart(2, "0")}:${s
          .toFixed(2)
          .padStart(5, "0")}`;
      }

      return `${m}:${s.toFixed(2).padStart(5, "0")}`;
    }

    function getVideo() {
      return (
        document.querySelector("video.html5-main-video") ||
        document.querySelector("ytd-player video") ||
        document.querySelector("video")
      );
    }

    function clampToDuration(v, t) {
      if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return t;
      return Math.max(0, Math.min(t, v.duration));
    }

    // CSP-safe element builder.
    // Avoids innerHTML because YouTube blocks it with Trusted Types CSP.
    function el(tag, attrs = {}, ...children) {
      const node = document.createElement(tag);

      for (const [key, value] of Object.entries(attrs)) {
        if (value == null) continue;

        if (key === "class") {
          node.className = value;
        } else if (key === "text") {
          node.textContent = value;
        } else if (key === "title") {
          node.title = value;
        } else if (key === "placeholder") {
          node.placeholder = value;
        } else if (key === "id") {
          node.id = value;
        } else {
          node.setAttribute(key, value);
        }
      }

      for (const child of children) {
        if (typeof child === "string") {
          node.appendChild(document.createTextNode(child));
        } else if (child) {
          node.appendChild(child);
        }
      }

      return node;
    }

    // ---------------- UI ----------------
    const PANEL_ID = "__yt_ab_repeat_panel";
    const STYLE_ID = "__yt_ab_repeat_style";
    let els = null;

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;

      const st = document.createElement("style");
      st.id = STYLE_ID;
      st.textContent = `
        #${PANEL_ID}{
          position: fixed;
          right: 16px;
          bottom: 16px;
          z-index: 2147483647;
          width: 290px;
          background: rgba(0,0,0,.84);
          color: #fff;
          border-radius: 14px;
          box-shadow: 0 10px 30px rgba(0,0,0,.45);
          font: 12.5px/1.35 system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif;
          padding: 12px;
        }
        #${PANEL_ID}.hidden{ display:none; }
        #${PANEL_ID} .title{
          font-weight:800;
          font-size: 13.5px;
          margin-bottom: 8px;
          display:flex;
          justify-content:space-between;
          align-items:center;
          gap:10px;
        }
        #${PANEL_ID} .pill{
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(255,255,255,.14);
          border: 1px solid rgba(255,255,255,.18);
          font-weight: 800;
          white-space: nowrap;
        }
        #${PANEL_ID} .row{
          display:flex;
          gap:8px;
          align-items:center;
          margin: 6px 0;
        }
        #${PANEL_ID} input{
          flex: 1;
          background: rgba(255,255,255,.12);
          border: 1px solid rgba(255,255,255,.18);
          border-radius: 10px;
          padding: 6px 8px;
          color: #fff;
          outline: none;
          min-width: 0;
        }
        #${PANEL_ID} input::placeholder{
          color: rgba(255,255,255,.55);
        }
        #${PANEL_ID} button{
          background: rgba(255,255,255,.14);
          border: 1px solid rgba(255,255,255,.18);
          color: #fff;
          border-radius: 10px;
          padding: 6px 8px;
          cursor: pointer;
        }
        #${PANEL_ID} button:hover{
          background: rgba(255,255,255,.22);
        }
        #${PANEL_ID} button.primary{
          background: rgba(255,255,255,.22);
          font-weight: 700;
        }
        #${PANEL_ID} .sep{
          height:1px;
          background: rgba(255,255,255,.12);
          margin: 8px 0;
        }
        #${PANEL_ID} .hint{
          opacity:.75;
          font-size: 11.5px;
        }
      `;

      document.documentElement.appendChild(st);
    }

    function normalizeAB() {
      const v = getVideo();

      if (v) {
        if (Number.isFinite(state.A)) state.A = clampToDuration(v, state.A);
        if (Number.isFinite(state.B)) state.B = clampToDuration(v, state.B);
      }

      if (
        Number.isFinite(state.A) &&
        Number.isFinite(state.B) &&
        state.B < state.A
      ) {
        const tmp = state.A;
        state.A = state.B;
        state.B = tmp;
      }
    }

    function render() {
      if (!els) return;

      els.panel.classList.toggle("hidden", !state.visible);
      els.pill.textContent = `LOOP: ${state.loop ? "ON" : "OFF"}`;

      if (document.activeElement !== els.inpA) {
        els.inpA.value = fmtTime(state.A);
      }

      if (document.activeElement !== els.inpB) {
        els.inpB.value = fmtTime(state.B);
      }
    }

    function createPanelIfMissing() {
      if (document.getElementById(PANEL_ID)) return;

      injectStyles();

      const panel = document.createElement("div");
      panel.id = PANEL_ID;

      panel.append(
        el(
          "div",
          { class: "title" },
          el("div", { text: "A–B Repeat" }),
          el("div", {
            id: "__yt_ab_loop",
            class: "pill",
            text: "LOOP: OFF",
          })
        ),

        el(
          "div",
          { class: "row" },
          el("input", {
            id: "__yt_ab_a",
            placeholder: "A time (e.g. 1:23.5)",
          }),
          el("button", {
            id: "__yt_ab_seta",
            title: "Set A to current time",
            text: "Set A",
          })
        ),

        el(
          "div",
          { class: "row" },
          el("input", {
            id: "__yt_ab_b",
            placeholder: "B time (e.g. 2:10)",
          }),
          el("button", {
            id: "__yt_ab_setb",
            title: "Set B to current time",
            text: "Set B",
          })
        ),

        el(
          "div",
          { class: "row" },
          el("button", { id: "__yt_ab_goa", text: "Go A" }),
          el("button", { id: "__yt_ab_gob", text: "Go B" }),
          el("button", {
            id: "__yt_ab_toggle",
            class: "primary",
            text: "Toggle",
          })
        ),

        el(
          "div",
          { class: "row" },
          el("button", { id: "__yt_ab_reset", text: "Reset" }),
          el("button", {
            id: "__yt_ab_hide",
            title: "Shift+L",
            text: "Hide",
          })
        ),

        el("div", { class: "sep" }),
        el("div", {
          class: "hint",
          text: "Keys: A=set A, B=set B, L=loop, R=reset, Shift+L=panel",
        })
      );

      // stop YouTube hotkeys while using panel
      for (const ev of ["keydown", "keyup", "keypress"]) {
        panel.addEventListener(
          ev,
          (e) => {
            e.stopPropagation();
          },
          true
        );
      }

      document.documentElement.appendChild(panel);

      els = {
        panel,
        pill: panel.querySelector("#__yt_ab_loop"),
        inpA: panel.querySelector("#__yt_ab_a"),
        inpB: panel.querySelector("#__yt_ab_b"),
        btnSetA: panel.querySelector("#__yt_ab_seta"),
        btnSetB: panel.querySelector("#__yt_ab_setb"),
        btnGoA: panel.querySelector("#__yt_ab_goa"),
        btnGoB: panel.querySelector("#__yt_ab_gob"),
        btnToggle: panel.querySelector("#__yt_ab_toggle"),
        btnReset: panel.querySelector("#__yt_ab_reset"),
        btnHide: panel.querySelector("#__yt_ab_hide"),
      };

      const bindInput = (inputEl, which) => {
        const apply = async () => {
          const v = getVideo();
          const t = parseTime(inputEl.value);

          if (!Number.isFinite(t)) {
            inputEl.value = which === "A" ? fmtTime(state.A) : fmtTime(state.B);
            return;
          }

          const clamped = v ? clampToDuration(v, t) : Math.max(0, t);

          if (which === "A") {
            state.A = clamped;
          } else {
            state.B = clamped;
          }

          normalizeAB();

          inputEl.value = fmtTime(which === "A" ? state.A : state.B);

          await saveState();
          render();
        };

        inputEl.addEventListener("blur", () => {
          apply();
        });

        inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
            inputEl.blur();
          }
        });
      };

      bindInput(els.inpA, "A");
      bindInput(els.inpB, "B");

      els.btnSetA.addEventListener("click", async () => {
        const v = getVideo();
        if (!v) return;

        state.A = v.currentTime;
        normalizeAB();

        await saveState();
        render();
      });

      els.btnSetB.addEventListener("click", async () => {
        const v = getVideo();
        if (!v) return;

        state.B = v.currentTime;
        normalizeAB();

        await saveState();
        render();
      });

      els.btnGoA.addEventListener("click", () => {
        const v = getVideo();
        if (!v || !Number.isFinite(state.A)) return;

        v.currentTime = clampToDuration(v, state.A);
        v.play().catch(() => {});
      });

      els.btnGoB.addEventListener("click", () => {
        const v = getVideo();
        if (!v || !Number.isFinite(state.B)) return;

        v.currentTime = clampToDuration(v, state.B);
        v.play().catch(() => {});
      });

      els.btnToggle.addEventListener("click", async () => {
        state.loop = !state.loop;

        await saveState();
        render();
      });

      els.btnReset.addEventListener("click", async () => {
        state.A = NaN;
        state.B = NaN;
        state.loop = false;

        await saveState();
        render();
      });

      els.btnHide.addEventListener("click", async () => {
        state.visible = false;

        await saveState();
        render();
      });
    }

    // ---------------- Loop engine ----------------
    let boundVideo = null;

    function bindToVideo(v) {
      if (!v || v === boundVideo) return;

      boundVideo = v;

      v.addEventListener(
        "timeupdate",
        () => {
          if (!state.loop) return;
          if (!Number.isFinite(state.A) || !Number.isFinite(state.B)) return;
          if (state.B <= state.A) return;

          if (v.currentTime >= state.B - EPSILON) {
            v.currentTime = state.A;

            if (v.paused) {
              v.play().catch(() => {});
            }
          }
        },
        { passive: true }
      );

      v.addEventListener(
        "loadedmetadata",
        async () => {
          normalizeAB();

          await saveState();
          render();
        },
        { passive: true }
      );
    }

    // ---------------- Routing handling ----------------
    let state = await loadState();

    async function onRouteMaybeChanged() {
      state = await loadState();

      createPanelIfMissing();
      render();

      const v = getVideo();
      if (v) bindToVideo(v);
    }

    // history hooks
    const _pushState = history.pushState;

    history.pushState = function (...args) {
      _pushState.apply(this, args);
      setTimeout(onRouteMaybeChanged, 0);
    };

    window.addEventListener("popstate", () => {
      setTimeout(onRouteMaybeChanged, 0);
    });

    // YouTube SPA navigation event
    window.addEventListener("yt-navigate-finish", () => {
      setTimeout(onRouteMaybeChanged, 0);
    });

    // Poll for late video creation
    (async () => {
      while (true) {
        createPanelIfMissing();
        render();

        const v = getVideo();
        if (v) bindToVideo(v);

        await sleep(700);
      }
    })();

    // Keybinds
    document.addEventListener(
      "keydown",
      async (e) => {
        // Shift+L panel toggle
        if (e.key === KEY_TOGGLE_PANEL) {
          state.visible = !state.visible;

          await saveState();
          render();

          e.preventDefault();
          e.stopPropagation();
          return;
        }

        const t = e.target;
        const tag = t?.tagName?.toLowerCase();

        if (tag === "input" || tag === "textarea" || t?.isContentEditable) {
          return;
        }

        const v = getVideo();
        if (!v) return;

        const k = e.key.toLowerCase();

        if (k === KEY_SET_A) {
          state.A = v.currentTime;
          normalizeAB();

          await saveState();
          render();

          e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (k === KEY_SET_B) {
          state.B = v.currentTime;
          normalizeAB();

          await saveState();
          render();

          e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (k === KEY_TOGGLE_LOOP) {
          state.loop = !state.loop;

          await saveState();
          render();

          e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (k === KEY_RESET) {
          state.A = NaN;
          state.B = NaN;
          state.loop = false;

          await saveState();
          render();

          e.preventDefault();
          e.stopPropagation();
          return;
        }
      },
      { capture: true }
    );

    // Initial
    onRouteMaybeChanged();
  }

  main().catch(console.error);
})();