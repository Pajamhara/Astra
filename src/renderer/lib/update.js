// Fenêtre de mise à jour, aux couleurs de l'application (remplace les boîtes de dialogue système)
(function (A) {
  let root = null, view = null, last = null, hidden = false;

  const size = (n) => (n >= 1048576 ? (n / 1048576).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " Mo" : Math.round(n / 1024) + " Ko");
  const ensure = () => {
    if (!root) { root = document.createElement("div"); root.id = "update-root"; document.body.appendChild(root); }
    return root;
  };
  const close = () => { if (root) root.innerHTML = ""; view = null; };
  const banner = () => A.$("#update-banner");

  function show(kind, { title, sub, body = "", foot = "" }) {
    ensure().innerHTML = `<div class="overlay"><div class="update-card" role="dialog" aria-modal="true" aria-label="${A.esc(title)}">
      <div class="head"><img src="assets/logo.svg" alt="" /><div><h2>${A.esc(title)}</h2><div class="sub">${sub}</div></div></div>
      ${body}<div class="foot">${foot}</div></div></div>`;
    view = kind;
    const overlay = A.$(".overlay", root);
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay && kind !== "downloading") close(); });
    return root;
  }
  const on = (sel, fn) => { const el = A.$(sel, root); if (el) el.onclick = fn; };
  const name = (s) => A.esc(s.app || "L'application");

  function render(s) {
    banner() && (banner().hidden = true);
    if (s.state === "available") {
      hidden = false;
      const notes = s.notes ? `<div class="notes"><h3>Nouveautés</h3>${A.esc(s.notes)}</div>` : "";
      show("available", {
        title: "Mise à jour disponible", sub: `${name(s)} ${A.esc(s.version)} est disponible`,
        body: `<div class="versions"><span class="ver">v${A.esc(s.current)}</span><span class="arrow">→</span><span class="ver new">v${A.esc(s.version)}</span></div>${notes}`,
        foot: `<button class="btn" data-later>Plus tard</button><button class="btn primary" data-go>${s.manualDownload ? "Ouvrir la page de téléchargement" : "Télécharger"}</button>`,
      });
      on("[data-later]", close);
      on("[data-go]", async () => {
        if (s.manualDownload) { await A.api("updateOpenPage"); close(); return; }
        render({ ...s, state: "downloading", percent: 0, transferred: 0, total: 0, speed: 0 });
        A.api("updateDownload");
      });
    } else if (s.state === "downloading") {
      if (view === "downloading" && root.innerHTML) { // mise à jour des chiffres sans redessiner la fenêtre
        A.$(".bar i", root).style.width = s.percent + "%";
        A.$(".detail", root).innerHTML = detail(s);
        return;
      }
      if (hidden) return paintBanner(s);
      show("downloading", {
        title: "Téléchargement en cours…", sub: `${name(s)} se met à jour`,
        body: `<div class="bar"><i style="width:${s.percent}%"></i></div><div class="detail">${detail(s)}</div>`,
        foot: `<button class="btn" data-hide>Continuer en arrière-plan</button>`,
      });
      on("[data-hide]", () => { hidden = true; close(); paintBanner(last); });
    } else if (s.state === "ready") {
      hidden = false;
      show("ready", {
        title: "Mise à jour prête", sub: `${name(s)} ${A.esc(s.version)} est prête à être installée`,
        body: `<p class="note">${name(s)} va redémarrer pour terminer l'installation. Tes données sont conservées.</p>`,
        foot: `<button class="btn" data-later>Plus tard</button><button class="btn primary" data-go>Redémarrer maintenant</button>`,
      });
      on("[data-later]", () => { close(); A.toast("La mise à jour s'installera à la fermeture"); });
      on("[data-go]", () => A.api("updateInstall"));
    } else if (s.state === "uptodate") {
      show("uptodate", { title: `${s.app || "L'application"} est à jour`, sub: `Tu utilises la dernière version (v${A.esc(s.current)})`, foot: `<button class="btn primary" data-ok>OK</button>` });
      on("[data-ok]", close);
    } else if (s.state === "error") {
      hidden = false;
      show("error", { title: "Mise à jour impossible", sub: A.esc(s.message || "Une erreur est survenue."), foot: `<button class="btn primary" data-ok>OK</button>` });
      on("[data-ok]", close);
    } else if (s.state === "dev") {
      show("dev", { title: "Mode développement", sub: "La recherche de mise à jour n'est active que dans l'application installée.", foot: `<button class="btn primary" data-ok>OK</button>` });
      on("[data-ok]", close);
    } else { hidden = false; close(); } // « idle »
  }

  // « 35 / 87 Mo » : l'unité n'est écrite qu'une fois
  const amount = (done, total) => {
    const MB = 1048576, big = total >= MB;
    const f = (n) => (big ? n / MB : n / 1024).toLocaleString("fr-FR", { maximumFractionDigits: big ? 0 : 0 });
    return `${f(done)} / ${f(total)} ${big ? "Mo" : "Ko"}`;
  };
  const detail = (s) =>
    `<span>${s.percent} %</span><span>${s.total ? amount(s.transferred, s.total) : ""}${s.speed ? ` · ${size(s.speed)}/s` : ""}</span>`;

  // Bandeau discret quand le téléchargement continue en arrière-plan
  function paintBanner(s) {
    const b = banner();
    if (!b || !s) return;
    b.hidden = false;
    b.innerHTML = `<span>Téléchargement de la mise à jour… ${s.percent} %</span><span class="bar"><i style="width:${s.percent}%"></i></span>`;
  }

  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root && root.innerHTML && view !== "downloading") close(); });

  A.update = {
    handle(s) {
      last = s;
      if (s.state === "downloading" && hidden) return paintBanner(s);
      render(s);
    },
  };
})(window.Astra);
