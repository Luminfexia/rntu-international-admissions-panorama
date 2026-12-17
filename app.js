"use strict";

document.documentElement.classList.add("js");

const menu = document.querySelector(".menu-toggle");
const nav = document.querySelector("#site-nav");
const navRow = document.querySelector(".nav-row");
function setMenu(open) {
  navRow.classList.toggle("menu-open", open);
  menu.setAttribute("aria-expanded", String(open));
}
menu.hidden = false;
menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") === "false"));
nav.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link || menu.getAttribute("aria-expanded") !== "true") return;
  setMenu(false);
  const target = document.getElementById(link.hash.slice(1));
  if (target) {
    if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
});
navRow.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menu.focus();
  }
});
matchMedia("(max-width: 1020px)").addEventListener("change", () => setMenu(false));

const video = document.querySelector("#video-dialog");
const player = video.querySelector(".video-player");
document.querySelectorAll("[data-video]").forEach(link => {
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !video.showModal) return;
    const id = link.dataset.video;
    if (!/^[\w-]{11}$/.test(id)) return;
    event.preventDefault();
    const frame = document.createElement("iframe");
    frame.title = "About RNTU campus video";
    frame.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    video.querySelector("#video-external").href = link.href;
    player.replaceChildren(frame);
    video.showModal();
  });
});
video.addEventListener("close", () => player.replaceChildren());

const form = document.querySelector("#enquiry-form");
const status = document.querySelector("#form-status");
const fallback = document.querySelector("#form-fallback");
const submit = form.querySelector("button[type=submit]");
const phone = form.elements.phone;
const submissionKey = form.elements.request_id;
const phoneIsValid = value => /^\+[0-9][0-9 .-]*$/.test(value) && /^\+[1-9]\d{7,14}$/.test(value.replace(/[^+0-9]/g, ""));
function validatePhone() {
  phone.setCustomValidity(phone.value && !phoneIsValid(phone.value.trim())
    ? "Enter an international number starting with +, including the country code." : "");
}
phone.addEventListener("input", validatePhone);
form.addEventListener("input", () => {
  submissionKey.value = "";
  if (status.dataset.state !== "pending") {
    status.hidden = true;
    fallback.hidden = true;
  }
});
document.querySelectorAll("[data-programme]").forEach(link => {
  link.addEventListener("click", () => {
    form.elements.programme.value = link.dataset.programme;
    form.elements.programme.dispatchEvent(new Event("input", { bubbles: true }));
  });
});
document.querySelectorAll("[data-scholarship]").forEach(link => {
  link.addEventListener("click", () => {
    if (!form.elements.message.value.trim()) {
      form.elements.message.value = "I would like to check my eligibility for the Africa Scholarship Programme.";
      form.elements.message.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
});

function showStatus(message, state, moveFocus = false) {
  status.textContent = message;
  status.dataset.state = state;
  status.hidden = false;
  if (moveFocus) status.focus({ preventScroll: true });
}
const offline = "This preview hasn’t been connected to the admissions team. Your enquiry hasn’t been sent.";
form.addEventListener("submit", async event => {
  event.preventDefault();
  validatePhone();
  if (!form.reportValidity() || submit.disabled) return;
  if (location.protocol === "file:") {
    showStatus(offline, "error", true);
    fallback.hidden = false;
    return;
  }
  const data = new FormData(form);
  const consentKey = submissionKey.value || Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  submissionKey.value = consentKey;
  data.set("request_id", consentKey);
  submit.disabled = true;
  form.setAttribute("aria-busy", "true");
  fallback.hidden = true;
  showStatus("Sending your enquiry…", "pending");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const response = await fetch(form.action, {
      method: "POST", headers: { Accept: "application/json" }, body: data, signal: controller.signal
    });
    const result = response.headers.get("content-type")?.includes("application/json") ? await response.json() : {};
    if (!response.ok || result.ok !== true) {
      const unavailable = result.code === "not_configured" || response.status === 404 || response.status === 405 || response.ok;
      showStatus(unavailable ? offline : (result.message || "We couldn’t confirm your enquiry. Please try again."), "error", true);
      fallback.hidden = !unavailable && response.status < 500;
      return;
    }
    if (submissionKey.value === consentKey) form.reset();
    showStatus("Thank you. Your enquiry was received by International Admissions.", "success", true);
    if (result.duplicate !== true) trackEnquiry();
  } catch {
    showStatus("We couldn’t confirm your enquiry. Please try again or contact International Admissions directly.", "error", true);
    fallback.hidden = false;
  } finally {
    clearTimeout(timeout);
    submit.disabled = false;
    form.removeAttribute("aria-busy");
  }
});

const tracking = window.rntuTracking || {};
const metaId = /^\d{5,24}$/.test(tracking.metaPixelId || "") ? tracking.metaPixelId : "";
const googleId = /^AW-\d{5,18}$/.test(tracking.googleAdsId || "") ? tracking.googleAdsId : "";
const googleLabel = /^[\w-]{2,100}$/.test(tracking.googleAdsConversionLabel || "") ? tracking.googleAdsConversionLabel : "";
const storageKey = "rntu-ad-consent-v1";
const privacy = document.querySelector("#privacy-dialog");
const privacyBanner = document.querySelector("#privacy-banner");
let adConsent;
try { adConsent = localStorage.getItem(storageKey); } catch { adConsent = null; }
let adsStarted = false;

function loadScript(url) {
  const script = document.createElement("script");
  script.async = true;
  script.src = url;
  document.head.append(script);
}
function switchAds(consent) {
  const granted = consent === "granted";
  if (!granted && adsStarted) {
    window.fbq?.("consent", "revoke");
    window.gtag?.("consent", "update", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    return;
  }
  if (!granted) return;
  if (adsStarted) {
    window.fbq?.("consent", "grant");
    window.gtag?.("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    return;
  }
  adsStarted = true;

  if (metaId) {
    const pixel = function () {
      if (pixel.callMethod) pixel.callMethod.apply(pixel, arguments);
      else pixel.queue.push(arguments);
    };
    pixel.queue = [];
    pixel.push = pixel;
    pixel.loaded = true;
    pixel.version = "2.0";
    window.fbq = pixel;
    window._fbq = pixel;
    pixel("set", "autoConfig", false, metaId);
    pixel("init", metaId);
    pixel("track", "PageView");
    loadScript("https://connect.facebook.net/en_US/fbevents.js");
  }
  if (googleId) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {
      ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied"
    });
    window.gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    window.gtag("js", new Date());
    window.gtag("config", googleId, { send_page_view: false, allow_enhanced_conversions: false });
    window.gtag("event", "page_view", { send_to: googleId });
    loadScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(googleId));
  }
}
function trackEnquiry() {
  if (adConsent !== "granted") return;
  if (metaId) window.fbq?.("track", "Lead");
  if (googleId && googleLabel) window.gtag?.("event", "conversion", { send_to: googleId + "/" + googleLabel });
}
if (metaId || googleId) {
  const settings = document.querySelector("#privacy-settings");
  settings.hidden = false;
  settings.addEventListener("click", () => {
    if (privacy.showModal) privacy.showModal();
    else privacyBanner.hidden = false;
  });
  privacyBanner.hidden = adConsent === "granted" || adConsent === "denied";
  switchAds(adConsent);
  document.querySelectorAll("[data-ads-consent]").forEach(button => {
    button.addEventListener("click", () => {
      adConsent = button.dataset.adsConsent;
      try { localStorage.setItem(storageKey, adConsent); } catch { /* This page still honors the choice. */ }
      privacyBanner.hidden = true;
      if (privacy.open) privacy.close();
      switchAds(adConsent);
    });
  });
  window.addEventListener("storage", event => {
    if (event.key !== storageKey) return;
    adConsent = event.newValue;
    privacyBanner.hidden = adConsent === "granted" || adConsent === "denied";
    switchAds(adConsent);
  });
}



const orbitToggle = document.querySelector(".orbit-toggle");
if (orbitToggle) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const orbitHero = orbitToggle.closest(".modern-hero");
  const syncOrbitToggle = () => { orbitToggle.hidden = reducedMotion.matches; };
  syncOrbitToggle();
  reducedMotion.addEventListener("change", syncOrbitToggle);
  orbitToggle.addEventListener("click", () => {
    const paused = orbitHero.classList.toggle("orbit-paused");
    orbitToggle.setAttribute("aria-pressed", String(paused));
    orbitToggle.textContent = paused ? "Play orbit" : "Pause orbit";
  });
}
