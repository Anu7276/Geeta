/**
 * Krishna Landing Page - Intro Animation Module
 * Pure vanilla JS + GSAP 3.15.1
 * Single deterministic driver with SVG mask-based pen writing + smooth HTML flute slide-in
 */

import { VIEWBOX, GLYPHS } from "./glyphs.js";
import { CONFIG } from "./intro.config.js";

// Helper ease for hop jumps between strokes
function easeInOutQuad(p) {
  return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
}

// Exact cubic-bezier(0.4, 0, 0.2, 1) easing for foreground dissolve
function easeStandard(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let u = x;
  for (let i = 0; i < 6; i++) {
    const inv = 1 - u;
    const fx = 3 * inv * inv * u * 0.4 + 3 * inv * u * u * 0.2 + u * u * u - x;
    const dfx = 3 * inv * inv * 0.4 + 6 * inv * u * (0.2 - 0.4) + 3 * u * u * (1 - 0.2);
    if (Math.abs(dfx) < 1e-6) break;
    u = Math.min(Math.max(u - fx / dfx, 0), 1);
  }
  const inv = 1 - u;
  return 3 * inv * inv * u * 0.0 + 3 * inv * u * u * 1.0 + u * u * u;
}

function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

// Preload image with decode() fallback
function preloadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve();
    const img = new Image();
    img.src = src;
    if (img.decode) {
      img.decode().then(resolve).catch((err) => {
        console.warn("Flute image decode failed, continuing intro:", err);
        resolve();
      });
    } else {
      img.onload = () => resolve();
      img.onerror = (err) => {
        console.warn("Flute image load failed, continuing intro:", err);
        resolve();
      };
    }
  });
}

/**
 * Plays the intro animation.
 * @param {HTMLElement} rootEl - DOM element to mount the intro overlay into (defaults to document.body).
 * @param {Object} options - Configuration options.
 * @param {Function} [options.onComplete] - Callback fired when intro completes or exits.
 * @returns {Promise<void>} Resolves when the intro has fully exited.
 */
export function playIntro(rootEl = document.body, { onComplete } = {}) {
  return new Promise((resolve) => {
    // Check skip conditions
    const urlParams = new URLSearchParams(window.location.search);
    const hasSkipIntro = urlParams.has("skipIntro");
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gsap = window.gsap;

    if (hasSkipIntro || prefersReducedMotion || !gsap) {
      if (!gsap && !hasSkipIntro && !prefersReducedMotion) {
        console.warn("GSAP library not found. Skipping intro animation.");
      }
      document.documentElement.classList.remove("intro-pending");
      if (typeof onComplete === "function") {
        onComplete();
      }
      resolve();
      return;
    }

    // Preload flute.png, optional 3D ribbon module, and Amita font (capped at 1500ms) in parallel
    const shouldLoadRibbon = Boolean(CONFIG.ribbonEnabled && !navigator.connection?.saveData);
    const loadRibbon = shouldLoadRibbon
      ? import("./ribbon/ribbon.js").catch((err) => {
          console.warn("3D ribbon module failed to load, continuing without ribbon:", err);
          return null;
        })
      : Promise.resolve(null);
    const loadRibbonFont = shouldLoadRibbon && document.fonts?.load
      ? Promise.race([
          document.fonts.load('700 92px "Amita"', "ॐ नमो भगवते वासुदेवाय ॥").catch(() => null),
          new Promise((r) => setTimeout(r, 1500)),
        ])
      : Promise.resolve();

    Promise.all([preloadImage(CONFIG.fluteSrc), loadRibbon, loadRibbonFont]).then(([, ribbonModule]) => {
      startIntroAnimation(ribbonModule);
    });

    function startIntroAnimation(ribbonModule) {
      // 5.1 Setup: Lock html + body scroll and hide real cursor
      const prevHtmlOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.body.classList.add("intro-active");

      // Create full-screen fixed overlay
      const overlay = document.createElement("div");
      overlay.className = "intro-overlay";

      // 3.1 Intro stage: wraps SVG and HTML flute for hardware-accelerated transforms
      const stage = document.createElement("div");
      stage.className = "intro-stage";
      stage.style.position = "relative";
      stage.style.width = CONFIG.textWidth;
      stage.style.overflow = "visible";

      // Create SVG element filling the stage
      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", `${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.w} ${VIEWBOX.h}`);
      svg.setAttribute("class", "intro-svg");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "श्री कृष्णाय नमः");
      svg.setAttribute("lang", "hi");
      svg.style.width = "100%";
      svg.style.height = "auto";
      svg.style.overflow = "visible";
      svg.style.display = "block";

      const defs = document.createElementNS(svgNS, "defs");
      svg.appendChild(defs);

      const glyphsGroup = document.createElementNS(svgNS, "g");
      glyphsGroup.setAttribute("class", "intro-glyphs-group");
      svg.appendChild(glyphsGroup);

      // 3.2 HTML flute <img> element as child of stage (outside SVG to avoid repainting SVG masks)
      const fluteImg = document.createElement("img");
      fluteImg.className = "intro-flute";
      fluteImg.src = CONFIG.fluteSrc;
      fluteImg.alt = "";
      fluteImg.style.position = "absolute";
      fluteImg.style.pointerEvents = "none";
      fluteImg.style.opacity = "0";
      fluteImg.style.willChange = "transform";
      fluteImg.style.backfaceVisibility = "hidden";

      // Position relative to viewBox percentages so it scales with the text
      const leftPercent = ((CONFIG.fluteBox.x - VIEWBOX.x) / VIEWBOX.w) * 100;
      const topPercent = ((CONFIG.fluteBox.y - VIEWBOX.y) / VIEWBOX.h) * 100;
      const widthPercent = (CONFIG.fluteBox.w / VIEWBOX.w) * 100;

      fluteImg.style.left = `${leftPercent}%`;
      fluteImg.style.top = `${topPercent}%`;
      fluteImg.style.width = `${widthPercent}%`;
      fluteImg.style.height = "auto";

      stage.appendChild(svg);
      stage.appendChild(fluteImg);

      // Cursor element: tip hotspot is at (8.2, 4.9) within 28x28 viewBox
      const tipOffsetX = (8.2 / 28) * CONFIG.cursorSizePx;
      const tipOffsetY = (4.9 / 28) * CONFIG.cursorSizePx;

      const cursor = document.createElement("img");
      cursor.src = "assets/cursor.svg";
      cursor.className = "intro-cursor";
      cursor.alt = "";
      cursor.style.position = "fixed";
      cursor.style.top = "0";
      cursor.style.left = "0";
      cursor.style.pointerEvents = "none";
      cursor.style.opacity = "0";
      cursor.style.width = `${CONFIG.cursorSizePx}px`;
      cursor.style.height = `${CONFIG.cursorSizePx}px`;
      cursor.style.willChange = "transform";
      cursor.style.transformOrigin = "0 0";

      overlay.appendChild(stage);
      overlay.appendChild(cursor);
      rootEl.appendChild(overlay);

      // Optional 3D ribbon between stage and cursor (non-fatal if WebGL/CDN fails)
      let ribbon = null;
      if (ribbonModule && typeof ribbonModule.createRibbon === "function") {
        try {
          const candidate = ribbonModule.createRibbon({
            stage,
            config: {
              spaceEnabled: CONFIG.spaceEnabled,
              galaxyEnabled: CONFIG.galaxyEnabled,
            },
          });
          if (candidate && candidate.backCanvas) {
            ribbon = candidate;
          }
        } catch (err) {
          console.warn("3D ribbon initialization failed, continuing without ribbon:", err);
          ribbon = null;
        }
      }

      // Helper to compute off-screen startPx for the flute (slides in from left to right)
      function getFluteStartPx() {
        const stageRect = stage.getBoundingClientRect();
        const scale = (stageRect.width > 0 ? stageRect.width : 1000) / VIEWBOX.w;
        const fluteLeftOnScreen = stageRect.left + ((CONFIG.fluteBox.x - VIEWBOX.x) * scale);
        const fluteWidthOnScreen = CONFIG.fluteBox.w * scale;
        return -(fluteLeftOnScreen + fluteWidthOnScreen + 40);
      }

      // Build DOM for each glyph: mask with stroke paths, and one visible solid path
      const glyphFillPaths = [];
      const strokeElements = [];

      GLYPHS.forEach((glyph, gi) => {
        const maskId = `m${gi}`;
        const mask = document.createElementNS(svgNS, "mask");
        mask.setAttribute("id", maskId);
        mask.setAttribute("maskUnits", "userSpaceOnUse");
        mask.setAttribute("x", `${VIEWBOX.x}`);
        mask.setAttribute("y", `${VIEWBOX.y}`);
        mask.setAttribute("width", `${VIEWBOX.w}`);
        mask.setAttribute("height", `${VIEWBOX.h}`);

        const glyphStrokes = [];

        glyph.strokes.forEach((stroke) => {
          const strokePath = document.createElementNS(svgNS, "path");
          strokePath.setAttribute("d", stroke.d);
          strokePath.setAttribute("fill", "none");
          strokePath.setAttribute("stroke", "#ffffff");
          strokePath.setAttribute("stroke-width", stroke.w.toString());
          strokePath.setAttribute("stroke-linecap", "round");
          strokePath.setAttribute("stroke-linejoin", "round");
          mask.appendChild(strokePath);
          glyphStrokes.push(strokePath);
        });

        defs.appendChild(mask);
        strokeElements.push(glyphStrokes);

        // Visible solid glyph path
        const glyphPath = document.createElementNS(svgNS, "path");
        glyphPath.setAttribute("d", glyph.d);
        glyphPath.setAttribute("fill", "var(--ink-light)");
        glyphPath.setAttribute("stroke", "none");
        glyphPath.setAttribute("mask", `url(#${maskId})`);
        glyphsGroup.appendChild(glyphPath);
        glyphFillPaths.push(glyphPath);
      });

      // Flatten all strokes into ordered segments
      const segments = [];
      let prevEnd = null;

      GLYPHS.forEach((glyph, gi) => {
        glyph.strokes.forEach((stroke, si) => {
          const pathEl = strokeElements[gi][si];
          const L = pathEl.getTotalLength();
          const start = pathEl.getPointAtLength(0);
          const end = pathEl.getPointAtLength(L);

          // Set initial mask stroke-dasharray & dashoffset (fully hidden)
          pathEl.setAttribute("stroke-dasharray", `${L} ${L}`);
          pathEl.setAttribute("stroke-dashoffset", `${L}`);
          pathEl.style.strokeDashoffset = `${L}px`;

          const drawDur = L / CONFIG.speedUnitsPerSec;

          let hopDur = 0;
          if (prevEnd) {
            const dist = Math.hypot(start.x - prevEnd.x, start.y - prevEnd.y);
            hopDur = clamp(dist / CONFIG.hopSpeed, CONFIG.hopMinSec, CONFIG.hopMaxSec);
          }

          segments.push({
            gi,
            si,
            path: pathEl,
            L,
            start: { x: start.x, y: start.y },
            end: { x: end.x, y: end.y },
            prevEnd: prevEnd ? { x: prevEnd.x, y: prevEnd.y } : null,
            drawDur,
            hopDur,
            hopStart: 0,
            hopEnd: 0,
            drawStart: 0,
            drawEnd: 0,
          });

          prevEnd = { x: end.x, y: end.y };
        });
      });

      // Schedule start/end times
      let currentTime = CONFIG.startDelaySec;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (i > 0) {
          seg.hopStart = currentTime;
          seg.hopEnd = currentTime + seg.hopDur;
          currentTime = seg.hopEnd;
        } else {
          seg.hopStart = currentTime;
          seg.hopEnd = currentTime;
        }
        seg.drawStart = currentTime;
        seg.drawEnd = currentTime + seg.drawDur;
        currentTime = seg.drawEnd;
      }

      const T = currentTime;

      // Helper for coordinate mapping
      const svgPoint = svg.createSVGPoint();

      // Deterministic render function of state.t
      const state = { t: 0 };

      function render() {
        const t = state.t;

        // 1. Update every stroke's mask path offset
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          const progress = clamp((t - seg.drawStart) / seg.drawDur, 0, 1);
          const offset = seg.L * (1 - progress);
          seg.path.style.strokeDashoffset = `${offset}px`;
          seg.path.setAttribute("stroke-dashoffset", offset.toString());
        }

        // 2. Cursor opacity: 0 to 1 over cursorFadeInSec during startDelaySec, then 1
        if (t < CONFIG.cursorFadeInSec) {
          cursor.style.opacity = clamp(t / CONFIG.cursorFadeInSec, 0, 1).toString();
        } else {
          cursor.style.opacity = "1";
        }

        // 3. Cursor position
        let penX, penY;

        if (t <= segments[0].drawStart) {
          // Before writing starts: sit at first stroke's start point
          penX = segments[0].start.x;
          penY = segments[0].start.y;
        } else if (t >= T) {
          // After writing ends: stay at last stroke's end point
          const lastSeg = segments[segments.length - 1];
          penX = lastSeg.end.x;
          penY = lastSeg.end.y;
        } else {
          // Find active segment
          for (let i = 0; i < segments.length; i++) {
            const seg = segments[i];
            if (i > 0 && t >= seg.hopStart && t < seg.hopEnd) {
              // In a hop between strokes
              const hopProgress = clamp((t - seg.hopStart) / seg.hopDur, 0, 1);
              const eased = easeInOutQuad(hopProgress);
              penX = seg.prevEnd.x + (seg.start.x - seg.prevEnd.x) * eased;
              penY = seg.prevEnd.y + (seg.start.y - seg.prevEnd.y) * eased;
              break;
            } else if (t >= seg.drawStart && t <= seg.drawEnd) {
              // Actively drawing a stroke
              const drawProgress = clamp((t - seg.drawStart) / seg.drawDur, 0, 1);
              const pt = seg.path.getPointAtLength(drawProgress * seg.L);
              penX = pt.x;
              penY = pt.y;
              break;
            }
          }
        }

        if (penX !== undefined && penY !== undefined) {
          svgPoint.x = penX;
          svgPoint.y = penY;
          const ctm = svg.getScreenCTM();
          if (ctm) {
            const screenPt = svgPoint.matrixTransform(ctm);
            cursor.style.transform = `translate3d(${screenPt.x - tipOffsetX}px, ${screenPt.y - tipOffsetY}px, 0)`;
          } else {
            const r = svg.getBoundingClientRect();
            const scale = (r.width > 0 ? r.width : 1000) / VIEWBOX.w;
            const screenX = r.left + (penX - VIEWBOX.x) * scale;
            const screenY = r.top + (penY - VIEWBOX.y) * scale;
            cursor.style.transform = `translate3d(${screenX - tipOffsetX}px, ${screenY - tipOffsetY}px, 0)`;
          }
        }
      }

      // Render initial frame at t = 0
      render();

      let isWritingDone = false;
      let isCleanedUp = false;
      let isExiting = false;
      let exitTimeline = null;
      let galaxyTimeline = null;

      function finish() {
        if (isCleanedUp) return;
        isCleanedUp = true;

        if (writingTween) writingTween.kill();
        if (exitTimeline) exitTimeline.kill();
        if (galaxyTimeline) galaxyTimeline.kill();

        if (ribbon) {
          try {
            ribbon.dispose();
          } catch (err) {
            console.warn("Error disposing 3D ribbon:", err);
          }
          ribbon = null;
        }

        window.removeEventListener("keydown", onKeyDown);
        overlay.removeEventListener("click", onOverlayClick);

        if (overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
        document.body.classList.remove("intro-active");
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.documentElement.classList.remove("intro-pending");

        if (typeof onComplete === "function") {
          onComplete();
        }
        resolve();
      }

      function onWritingEnd() {
        if (isWritingDone) return exitTimeline;
        isWritingDone = true;

        // Remove mask attribute from every glyph path so full solid outline shows
        glyphFillPaths.forEach((path) => {
          path.removeAttribute("mask");
        });

        const startPx = getFluteStartPx();

        // Exit timeline
        exitTimeline = gsap.timeline({
          onComplete: finish,
        });

        // Fade cursor out over cursorFadeOutSec starting at 0
        exitTimeline.to(
          cursor,
          {
            opacity: 0,
            duration: CONFIG.cursorFadeOutSec,
            ease: "power1.out",
          },
          0
        );

        // Flute starts at moment writing ends plus fluteDelaySec
        const fluteStartTime = CONFIG.fluteDelaySec;

        // 3.3 GSAP transform-only animation with force3D: true (horizontal straight line from left to right)
        exitTimeline.fromTo(
          fluteImg,
          {
            x: startPx,
            opacity: 1,
          },
          {
            x: 0,
            duration: CONFIG.fluteSlideSec,
            ease: CONFIG.fluteEase,
            force3D: true,
          },
          fluteStartTime
        );

        // Flute lands at:
        const fluteLandedTime = fluteStartTime + CONFIG.fluteSlideSec;

        let ribbonEnd = fluteLandedTime;
        if (ribbon) {
          const ribbonStart = Math.max(0, fluteLandedTime + CONFIG.ribbonStartOffsetSec);
          const R = { head: 0, settle: 0, glint: 0 };
          const push = () => ribbon.setState(R);

          const headEnd = ribbonStart + CONFIG.ribbonHeadSec;
          const settleStart = ribbonStart + CONFIG.ribbonSettleDelaySec;
          const settleEnd = settleStart + CONFIG.ribbonSettleSec;
          const glintStart = ribbonStart + CONFIG.ribbonGlintAtSec;
          const glintEnd = glintStart + CONFIG.ribbonGlintSec;
          ribbonEnd = Math.max(headEnd, settleEnd, glintEnd);

          exitTimeline
            .to(R, { head: 1, duration: CONFIG.ribbonHeadSec, ease: CONFIG.ribbonHeadEase, onUpdate: push }, ribbonStart)
            .to(R, { settle: 1, duration: CONFIG.ribbonSettleSec, ease: CONFIG.ribbonSettleEase, onUpdate: push }, settleStart)
            .to(R, { glint: 1, duration: CONFIG.ribbonGlintSec, ease: "power1.inOut", onUpdate: push }, glintStart);

          if (CONFIG.spaceEnabled) {
            const S = { reveal: 0 };
            exitTimeline.to(
              S,
              {
                reveal: 1,
                duration: CONFIG.spaceRevealSec,
                ease: CONFIG.spaceRevealEase,
                onUpdate: () => ribbon.setSpaceReveal?.(S.reveal),
              },
              ribbonStart
            );
          }

          exitTimeline.call(() => ribbon.setIdle(true), null, ribbonEnd);
        }

        // Hold before dissolve/exit
        const exitStartTime = ribbon
          ? Math.max(fluteLandedTime, ribbonEnd) + CONFIG.ribbonHoldSec
          : fluteLandedTime + CONFIG.holdSec;

        if (CONFIG.galaxyEnabled && ribbon) {
          // Stage 2: Foreground dissolve (2.5s, cubic-bezier(0.4, 0, 0.2, 1))
          // Base space starfield & nebula stay at 100% opacity
          exitTimeline.eventCallback("onComplete", null);
          exitTimeline.addLabel("dissolve", exitStartTime);
          exitTimeline.call(() => ribbon.setIdle(false), null, "dissolve");

          const fgState = { op: 1 };
          exitTimeline.to(
            stage,
            {
              opacity: 0,
              y: CONFIG.fgDissolveLiftPx,
              filter: `blur(${CONFIG.fgDissolveBlurPx}px)`,
              duration: CONFIG.fgDissolveSec,
              ease: easeStandard,
            },
            "dissolve"
          );

          exitTimeline.to(
            fgState,
            {
              op: 0,
              duration: CONFIG.fgDissolveSec,
              ease: easeStandard,
              onUpdate: () => ribbon.setForegroundOpacity?.(fgState.op),
              onComplete: () => {
                // Stage 3 starts ONLY after foreground opacity has reached exactly 0
                stage.style.pointerEvents = "none";
                const G = { reveal: 0, form: 0 };
                galaxyTimeline = gsap.timeline();
                galaxyTimeline
                  .to(
                    G,
                    {
                      reveal: 1,
                      duration: CONFIG.galaxyRevealSec,
                      ease: "power2.out",
                      onUpdate: () => ribbon.setGalaxyState?.(G),
                    },
                    0
                  )
                  .to(
                    G,
                    {
                      form: 1,
                      duration: CONFIG.galaxyFormSec,
                      ease: "power2.inOut",
                      onUpdate: () => ribbon.setGalaxyState?.(G),
                    },
                    0
                  );
              },
            },
            "dissolve"
          );

          return exitTimeline;
        }

        exitTimeline.addLabel("exit", exitStartTime);

        // TODO(zoom): the zoom-forward transition will be inserted here later. Do not implement.

        // Exit phase:
        // Overlay background tweens to #f3f3f3 over exitSec
        exitTimeline.to(
          overlay,
          {
            backgroundColor: "#f3f3f3",
            duration: CONFIG.exitSec,
            ease: "power2.inOut",
          },
          "exit"
        );

        // Fade flute opacity to 0 during the first half of exitSec
        exitTimeline.to(
          fluteImg,
          {
            opacity: 0,
            duration: CONFIG.exitSec * 0.5,
            ease: "power1.out",
          },
          "exit"
        );

        if (ribbon) {
          exitTimeline.call(() => ribbon.setIdle(false), null, "exit");
          const glowState = { g: 1 };
          exitTimeline.to(
            glowState,
            {
              g: 0,
              duration: 0.25,
              ease: "power1.out",
              onUpdate: () => ribbon.setExitGlow?.(glowState.g),
            },
            "exit"
          );
          const canvases = [ribbon.backCanvas, ribbon.frontCanvas].filter(Boolean);
          if (canvases.length) {
            exitTimeline.to(
              canvases,
              {
                opacity: 0,
                duration: 0.35,
                ease: "power1.out",
              },
              "exit+=0.25"
            );
          }
        }

        // Big text goes dark then fades out
        exitTimeline.to(
          glyphFillPaths,
          {
            fill: "#212121",
            duration: CONFIG.exitSec * 0.45,
            ease: "power1.inOut",
          },
          "exit"
        );

        exitTimeline.to(
          glyphFillPaths,
          {
            fillOpacity: 0,
            duration: CONFIG.exitSec * 0.55,
            ease: "power1.out",
          },
          `exit+=${CONFIG.exitSec * 0.45}`
        );

        return exitTimeline;
      }

      // 5.3 One single deterministic GSAP tween for pen writing
      const writingTween = gsap.to(state, {
        t: T,
        duration: T,
        ease: "none",
        onUpdate: render,
        onComplete: () => {
          onWritingEnd();
        },
      });

      function runExitTransition() {
        if (isExiting || isCleanedUp) {
          finish();
          return;
        }
        isExiting = true;
        if (writingTween) writingTween.kill();
        if (exitTimeline) exitTimeline.kill();
        if (galaxyTimeline) galaxyTimeline.kill();

        const tl = gsap.timeline({ onComplete: finish });
        tl.to(overlay, { backgroundColor: "#f3f3f3", duration: CONFIG.exitSec, ease: "power2.inOut" }, 0);
        tl.to(stage, { opacity: 0, duration: CONFIG.exitSec * 0.5, ease: "power1.out" }, 0);
        if (ribbon) {
          ribbon.setIdle(false);
          const glowState = { g: 1 };
          tl.to(glowState, { g: 0, duration: 0.25, ease: "power1.out", onUpdate: () => ribbon.setExitGlow?.(glowState.g) }, 0);
          const canvases = [ribbon.backCanvas, ribbon.frontCanvas].filter(Boolean);
          if (canvases.length) {
            tl.to(canvases, { opacity: 0, duration: 0.35, ease: "power1.out" }, 0.25);
          }
        }
      }

      // Esc or click skip handler
      function handleSkip() {
        if (CONFIG.galaxyEnabled && ribbon) {
          if (isExiting) {
            finish();
            return;
          }
          runExitTransition();
          return;
        }
        if (!isWritingDone) {
          writingTween.kill();
          state.t = T;
          render();
          const tl = onWritingEnd();
          if (tl) {
            // Jump flute straight to final position (x=0, opacity 1)
            gsap.set(fluteImg, { x: 0, opacity: 1 });
            if (ribbon) {
              ribbon.setState({ head: 1, settle: 1, glint: 1 });
              ribbon.setSpaceReveal?.(1);
              ribbon.setIdle(true);
            }
            tl.seek("exit");
            tl.play();
          }
        } else if (!isCleanedUp) {
          if (exitTimeline) {
            if (exitTimeline.time() < exitTimeline.labels.exit) {
              gsap.set(fluteImg, { x: 0, opacity: 1 });
              if (ribbon) {
                ribbon.setState({ head: 1, settle: 1, glint: 1 });
              ribbon.setSpaceReveal?.(1);
                ribbon.setIdle(true);
              }
              exitTimeline.seek("exit");
              exitTimeline.play();
            } else {
              exitTimeline.progress(1);
              finish();
            }
          } else {
            finish();
          }
        }
      }

      function onOverlayClick() {
        handleSkip();
      }

      function onKeyDown(e) {
        if (e.key === "Escape") {
          handleSkip();
        }
      }

      overlay.addEventListener("click", onOverlayClick);
      window.addEventListener("keydown", onKeyDown);
    }
  });
}
