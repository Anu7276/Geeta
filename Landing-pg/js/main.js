/**
 * Main application entry point.
 * Boots the intro animation, then reveals the application shell.
 */

import { playIntro } from "./intro/intro.js";

function initApp() {
  playIntro(document.body, {
    onComplete: () => {
      // Remove pending intro flag and reveal application shell
      document.documentElement.classList.remove("intro-pending");
      document.body.classList.add("is-ready");
    },
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
