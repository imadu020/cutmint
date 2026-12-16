/* CutMint — ad loader. Adsterra wired 5 Dec 2026 (site 6255138).
   page-top = 728x90 banner (below lede/CTA on guides, mid-page on home)
   native   = Native banner, ONE per page (below the editor on home,
              mid-page before the FAQ on guides)
   page-bottom = 300x250 banner at page end. No popunder.
   Per-placement invoke keys wired 9 Dec 2026 (Adsterra harvest): Native 32674619 · Smartlink 32674620 · 300x250 32674621 · 728x90 32674622.
   Smartlink (footer "Sponsored" + once-per-session after download) is
   separate and settled — untouched by this loader. */
window.ADS_CONFIG = {
  slots: {
    "page-top": "<script>atOptions={'key':'55fac25b107e05aae35843be7f85dacb','format':'iframe','height':90,'width':728,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/55fac25b107e05aae35843be7f85dacb/invoke.js\"></script>",
    "native": "<script async fetchpriority=\"high\" data-cfasync=\"false\" src=\"https://bauval.org/21/c5017eec86962367ddd942fec22fa77d/invoke.js\"></script><div id=\"container-c5017eec86962367ddd942fec22fa77d\"></div>",
    "page-bottom": "<script>atOptions={'key':'690d98b189c7532ae473f9e5f4973f5e','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/690d98b189c7532ae473f9e5f4973f5e/invoke.js\"></script>"
  }
};

/* Loader (16 Dec fix, same as ImageTools): fills any .ad-slot whose
   data-slot has a code.
   - Slots load ONE AT A TIME. The two banner units share the global
     `atOptions`; injecting both at once let the second unit's config
     overwrite the first before its script ran, so at most one banner
     could show. Sequential loading keeps each config with its script.
   - The "Advertisement" label appears only when an ad actually fills.
   - A slot whose ad never fills removes itself after 20s (the old
     loader marked slots filled instantly and deleted code-less slots
     at 4.5s; slow mobile fill needs the longer window).
   - A slot hidden by CSS at this width (728px leader on phones) is
     not loaded at all — no invisible impressions. */
(function () {
  var cfg = window.ADS_CONFIG;
  if (!cfg || !cfg.slots) return;

  function filled(el) {
    var ok = false;
    el.querySelectorAll("iframe").forEach(function (f) {
      if (f.offsetHeight > 0) ok = true;
    });
    if (!ok) {
      el.querySelectorAll("[id^='container-']").forEach(function (c) {
        if (c.childElementCount > 0 && c.offsetHeight > 0) ok = true;
      });
    }
    return ok;
  }

  function watch(el) {
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (filled(el)) {
        el.classList.add("filled");
        clearInterval(t);
      } else if (tries >= 40) { /* 20s */ 
        clearInterval(t);
        el.remove();
      }
    }, 500);
  }

  function run() {
    var queue = Array.prototype.slice.call(document.querySelectorAll(".ad-slot[data-slot]"));
    (function loadNext() {
      var el = queue.shift();
      if (!el) return;
      var code = cfg.slots[el.getAttribute("data-slot")];
      if (!code || getComputedStyle(el).display === "none") {
        if (!code) el.remove();
        loadNext();
        return;
      }
      var label = document.createElement("div");
      label.className = "ad-label";
      label.textContent = "Advertisement";
      var body = document.createElement("div");
      body.className = "ad-body";
      body.innerHTML = code;
      el.appendChild(label);
      el.appendChild(body);
      watch(el);
      // Re-run scripts in order; wait for each external script to execute
      // before touching the next slot, so `atOptions` is never clobbered.
      var scripts = Array.prototype.slice.call(body.querySelectorAll("script"));
      (function runScript() {
        var old = scripts.shift();
        if (!old) { loadNext(); return; }
        var s = document.createElement("script");
        for (var i = 0; i < old.attributes.length; i++) {
          s.setAttribute(old.attributes[i].name, old.attributes[i].value);
        }
        if (old.textContent) s.textContent = old.textContent;
        var advanced = false;
        function advance() { if (!advanced) { advanced = true; runScript(); } }
        if (s.src) {
          s.onload = advance;
          s.onerror = advance;
          setTimeout(advance, 4000); /* never stall the queue */
        }
        old.replaceWith(s);
        if (!s.src) advance();
      })();
    })();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else { run(); }
})();
