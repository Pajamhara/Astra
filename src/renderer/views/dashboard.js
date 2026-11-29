// Tableau de bord : chiffres clés, valeur du parc dans le temps, garanties, derniers changements
(function (A) {
  A.views.dashboard = {
    async render(root) {
      const [d, series] = await Promise.all([A.api("dashboard"), A.api("parkValueSeries")]);
      const empty = d.itemCount === 0 && A.state.machines.length === 0;

      root.innerHTML = `
        <div class="page-head"><h1>Tableau de bord</h1>
          <div class="head-actions"><button class="btn" id="add-machine">＋ Machine</button><button class="btn primary" id="add-item">＋ Matériel</button></div></div>
        ${empty ? `<section class="card">${A.emptyState("Bienvenue dans Atlas ! Commence par créer une machine (ton PC, ton portable…), puis ajoute-lui ses composants avec leur date d'achat et leur prix : Atlas reconstituera toute son histoire.", "＋ Créer ma première machine", "first-machine")}</section>` : `
        <div class="kpis four">
          <div class="kpi money"><div class="label">Total investi</div><div class="value">${A.money(d.totalSpent)}</div><div class="sub">${d.itemCount} matériel(s) acheté(s)</div></div>
          <div class="kpi"><div class="label">Parc actuel</div><div class="value">${A.money(d.ownedValue)}</div><div class="sub">${d.ownedCount} matériel(s) · ${d.machineCount} machine(s)</div></div>
          <div class="kpi"><div class="label">Dépensé en ${A.esc(d.today.slice(0, 4))}</div><div class="value">${A.money(d.thisYear)}</div><div class="sub">&nbsp;</div></div>
          <div class="kpi money"><div class="label">Coût net</div><div class="value">${A.money(d.netCost)}</div><div class="sub">${d.soldCount ? `après ${A.money(d.soldTotal)} de revente` : "aucune revente"}</div></div>
        </div>
        <section class="card">
          <div class="card-head"><h2>Valeur d'achat du parc dans le temps</h2><span class="muted">Matériel possédé, fin de chaque mois</span></div>
          <div class="chart" id="park"></div>
        </section>
        <div class="grid-2">
          <section class="card"><div class="card-head"><h2>Garanties à surveiller</h2><span class="muted">90 prochains jours</span></div><div id="warranties"></div></section>
          <section class="card"><div class="card-head"><h2>Derniers changements</h2></div><div id="recent"></div></section>
        </div>`}`;

      A.$("#add-machine", root).onclick = () => A.openMachineForm();
      A.$("#add-item", root).onclick = () => A.openItemForm();
      const first = A.$("#first-machine", root);
      if (first) first.onclick = () => A.openMachineForm();
      if (empty) return;

      A.charts.line(A.$("#park", root), {
        labels: series.map((s) => `${A.monthShort(s.month)} ${s.month.slice(2, 4)}`),
        series: [{ name: "Valeur", color: A.cssVar("--accent"), values: series.map((s) => s.value) }],
        height: 260,
        tooltip: (i) => `<div class="tt-title">${A.esc(A.monthLabel(series[i].month))}</div>` + A.ttLine("Valeur d'achat", A.money(series[i].value)) + A.ttLine("Matériels possédés", series[i].count),
      });

      const w = A.$("#warranties", root);
      w.innerHTML = d.warranties.length
        ? d.warranties.map((i) => {
            const days = Math.ceil((new Date(i.warranty_end + "T00:00:00") - new Date(d.today + "T00:00:00")) / 86400000);
            return `<div class="tl-line" style="justify-content:space-between;padding:6px 0">
              <span class="item-name">${A.esc(i.category_emoji || "📦")} ${A.esc(i.name)}<small>${A.esc(i.machine_name || "En stock")} · ${A.esc(A.fmtDate(i.warranty_end))}</small></span>
              <span class="badge ${days <= 30 ? "bad" : "warn"}">${days} j</span></div>`;
          }).join("")
        : `<div class="empty" style="padding:18px">Aucune garantie n'expire bientôt.</div>`;

      const r = A.$("#recent", root);
      r.innerHTML = d.recentEvents.length
        ? d.recentEvents.map((e) => `<div class="tl-line" style="justify-content:space-between;padding:6px 0">
            <span class="item-name">${A.esc(e.title)}<small>${A.esc(e.machine_name || "Général")} · ${A.esc(A.fmtDate(e.date))}</small></span>
            <span class="badge accent">${A.esc(A.state.meta.eventTypes[e.type] || e.type)}</span></div>`).join("")
        : `<div class="empty" style="padding:18px">Le journal est vide : il se remplit quand tu changes un composant.</div>`;
    },
  };
})(window.Atlas);
