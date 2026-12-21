(() => {
  const cookieName = "chronotomi_consent_v1";
  const cookieLifetime = 180 * 24 * 60 * 60;
  const isPolicyPage = document.body.hasAttribute("data-cookie-policy");
  const preloader = document.getElementById("preloader");
  let preloaderReady = !preloader;
  let temporaryChoice = null;
  let analyticsRequested = false;
  let settingsTrigger = null;

  const dialog = document.createElement("dialog");
  dialog.className = "cookie-consent";
  dialog.setAttribute("aria-labelledby", "cookie-consent-title");
  dialog.setAttribute("aria-describedby", "cookie-consent-description");
  dialog.innerHTML = `
    <div class="cookie-consent__content">
      <div class="cookie-consent__message">
        <h2 id="cookie-consent-title" class="cookie-consent__title" tabindex="-1" autofocus>Cookie settings</h2>
        <p id="cookie-consent-description" class="cookie-consent__description">
          We use a cookie to remember your choice. Analytics runs only if you agree.
        </p>
        <a class="cookie-consent__policy" href="/privacy#cookies">Read our cookie policy</a>
      </div>
      <div class="cookie-consent__actions">
        <button class="cookie-consent__choice" type="button" value="rejected">Reject analytics</button>
        <button class="cookie-consent__choice" type="button" value="accepted">Accept analytics</button>
      </div>
    </div>`;
  document.body.append(dialog);

  function validChoice(value) {
    return value === "accepted" || value === "rejected" ? value : null;
  }

  function readCookie() {
    try {
      const cookie = document.cookie.split(/;\s*/).find((entry) => entry.startsWith(`${cookieName}=`));
      return validChoice(cookie?.slice(cookieName.length + 1));
    } catch {
      return null;
    }
  }

  function readChoice() {
    if (temporaryChoice) return temporaryChoice;

    try {
      const sessionChoice = validChoice(sessionStorage.getItem(cookieName));
      if (sessionChoice) return sessionChoice;
    } catch {
      // The consent cookie may still be available.
    }
    return readCookie();
  }

  function saveChoice(choice) {
    try {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${cookieName}=${choice}; Max-Age=${cookieLifetime}; Path=/; SameSite=Lax${secure}`;
    } catch {
      // Some browser settings disable cookies.
    }

    const cookieSaved = readCookie() === choice;
    temporaryChoice = cookieSaved ? null : choice;
    try {
      if (cookieSaved) sessionStorage.removeItem(cookieName);
      else sessionStorage.setItem(cookieName, choice);
    } catch {
      // If storage is unavailable, keep the choice for this page.
    }
  }

  function allowsAnalytics() {
    return readChoice() === "accepted";
  }

  window.chronotomiConsent = { allowsAnalytics };

  function loadAnalytics() {
    if (analyticsRequested) return;
    analyticsRequested = true;

    window.va = function () {
      (window.vaq = window.vaq || []).push(arguments);
    };
    // Vercel processes this callback before its automatic page view.
    window.va("beforeSend", (event) => allowsAnalytics() ? event : null);

    const script = document.createElement("script");
    script.src = "/_vercel/insights/script.js";
    script.addEventListener("error", () => {
      delete window.va;
      delete window.vaq;
    }, { once: true });
    document.head.append(script);
  }

  function applyAnalyticsChoice(choice) {
    if (choice === "accepted") {
      loadAnalytics();
    } else {
      // Keep the beforeSend callback and discard any pending custom events.
      window.vaq?.splice(1);
    }
  }

  function openDialog(trigger = null) {
    if (dialog.open) return;
    settingsTrigger = trigger;
    dialog.showModal();
  }

  async function closeDialog() {
    if (!dialog.open || dialog.classList.contains("is-closing")) return;

    // Use the current position if the entrance animation is still running.
    dialog.style.setProperty("--cookie-consent-exit-from", getComputedStyle(dialog).transform);
    dialog.classList.add("is-closing");
    const animations = dialog.getAnimations?.() ?? [];
    if (animations.length) {
      await Promise.allSettled(animations.map((animation) => animation.finished));
    }

    dialog.close();
    dialog.classList.remove("is-closing");
    dialog.style.removeProperty("--cookie-consent-exit-from");
  }

  function syncChoice() {
    const choice = readChoice();
    applyAnalyticsChoice(choice);

    if (!choice && !isPolicyPage && preloaderReady) openDialog();
    if (choice && dialog.open && !settingsTrigger) closeDialog();
  }

  function watchPreloader() {
    const observer = new MutationObserver(checkPreloader);

    function checkPreloader() {
      const { display, visibility } = getComputedStyle(preloader);
      // The preloader's visibility transition keeps it visible until the fade ends.
      if (display !== "none" && visibility !== "hidden") return;

      preloaderReady = true;
      observer.disconnect();
      preloader.removeEventListener("transitionend", onTransitionFinished);
      preloader.removeEventListener("transitioncancel", onTransitionFinished);
      syncChoice();
    }

    function onTransitionFinished(event) {
      if (event.target === preloader) checkPreloader();
    }

    observer.observe(preloader, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
    preloader.addEventListener("transitionend", onTransitionFinished);
    preloader.addEventListener("transitioncancel", onTransitionFinished);
    checkPreloader();
  }

  dialog.querySelectorAll(".cookie-consent__choice").forEach((button) => {
    button.addEventListener("click", () => {
      if (dialog.classList.contains("is-closing")) return;
      saveChoice(button.value);
      applyAnalyticsChoice(button.value);
      closeDialog();
    });
  });

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (readChoice()) closeDialog();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    settingsTrigger?.focus({ preventScroll: true });
    settingsTrigger = null;
  });

  dialog.querySelector(".cookie-consent__policy").addEventListener("click", (event) => {
    if (dialog.classList.contains("is-closing")) {
      event.preventDefault();
    } else if (isPolicyPage) {
      settingsTrigger = null;
      dialog.close();
    }
  });

  document.querySelectorAll("[data-cookie-settings]").forEach((button) => {
    button.addEventListener("click", () => openDialog(button));
  });

  window.addEventListener("pageshow", syncChoice);
  window.addEventListener("focus", syncChoice);
  if (preloader && !isPolicyPage) watchPreloader();
  syncChoice();
})();
