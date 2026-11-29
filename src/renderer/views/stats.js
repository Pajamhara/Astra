// Statistiques : par année, par catégorie, valeur du parc, par machine
(function (A) {
  const TABS = [["years", "Par année"], ["categories", "Par catégorie"], ["park", "Valeur du parc"], ["machines", "Par machine"]];

  const renderers = {
    async years(el) {
      const rows = await A.api("spendByYear");
      if (!rows.length) return (el.innerHTML = A.emptyState("Aucune donnée pour l'instant."));
      const labels = rows.map((r) => r.year);
      el.innerHTML = `<div class="card-head"><h2>Achats par année</h2></div><div class="chart" id="chart"></div>
        <table style="margin-top:14px"><thead><tr><th>Année</th><th class="num">Matériels</th><th class="num">Total</th><th class="num">Moyenne</th></tr></thead>
        <tbody>${rows.slice().reverse().map((r) => `<tr><td>${r.year}</td><td class="num">${r.n}</td><td class="num money">${A.money(r.total)}</td><td class="num">${A.money(r.total / r.n)}</td></tr>`).join("")}</tbody></table>`;
      A.charts.bars(A.$("#chart", el), {
        labels, series: [{ name: "Achats", color: A.cssVar("--accent"), values: rows.map((r) => r.total) }], height: 280,
        tooltip: (i) => `<div class="tt-title">${labels[i]}</div>` + A.ttLine("Total", A.money(rows[i].total)) + A.ttLine("Matériels achetés", rows[i].n),
      });
    },
    async categories(el) {
      const rows = await A.api("spendByCategory");
      if (!rows.length) return (el.innerHTML = A.emptyState("Aucune donnée pour l'instant."));
      const total = rows.reduce((s, r) => s + r.total, 0);
      el.innerHTML = `<div class="card-head"><h2>Dépenses par catégorie</h2><span class="muted">Total ${A.money(total)}</span></div><div id="bars"></div>`;
      A.charts.hbars(A.$("#bars", el), rows.map((r) => ({
        label: `${r.emoji} ${r.name}`, color: r.color, value: r.total,
        tip: `<div class="tt-title">${A.esc(r.emoji)} ${A.esc(r.name)}</div>` + A.ttLine("Total", A.money(r.total)) + A.ttLine("Part", A.pct((r.total / total) * 100)) +
          A.ttLine("Matériels", r.n) + A.ttLine("Prix moyen", A.money(r.total / r.n)) + A.ttLine("Le plus cher", A.money(r.biggest)),
      })));
    },
    async park(el) {
      const s = await A.api("parkValueSeries");
      if (!s.length) return (el.innerHTML = A.emptyState("Aucune donnée pour l'instant."));
      el.innerHTML = `<div class="card-head"><h2>Valeur d'achat du parc</h2><span class="muted">Matériel possédé, fin de chaque mois</span></div><div class="chart" id="chart"></div>`;
      A.charts.line(A.$("#chart", el), {
        labels: s.map((x) => `${A.monthShort(x.month)} ${x.month.slice(2, 4)}`),
        series: [{ name: "Valeur", color: A.cssVar("--accent"), values: s.map((x) => x.value) }],
        tooltip: (i) => `<div class="tt-title">${A.esc(A.monthLabel(s[i].month))}</div>` + A.ttLine("Valeur d'achat", A.money(s[i].value)) + A.ttLine("Matériels possédés", s[i].count),
      });
    },
    async machines(el) {
      const ms = (await A.api("listMachines")).filter((m) => m.total_invested > 0);
      if (!ms.length) return (el.innerHTML = A.emptyState("Aucune machine avec du matériel pour l'instant."));
      const palette = [A.cssVar("--accent")];
      el.innerHTML = `<div class="card-head"><h2>Investissement par machine</h2><span class="muted">Le trait indique la configuration actuelle</span></div><div id="bars"></div>`;
      A.charts.hbars(A.$("#bars", el), ms.sort((a, b) => b.total_invested - a.total_invested).map((m) => ({
        label: m.name, color: palette[0], value: m.total_invested, mark: m.current_cost,
        tip: `<div class="tt-title">${A.esc(m.name)}</div>` + A.ttLine("Total investi", A.money(m.total_invested)) + A.ttLine("Configuration actuelle", A.money(m.current_cost)) + A.ttLine("Composants", m.item_count),
      })));
    },
  };

  A.views.stats = {
    async render(root) {
      const tab = A.state.statsTab;
      root.innerHTML = `<div class="page-head"><h1>Statistiques</h1></div>
        <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>
        <section class="card" id="stats-body"></section>`;
      root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { A.state.statsTab = b.dataset.tab; A.refresh(); }));
      await renderers[tab](A.$("#stats-body", root));
    },
  };
})(window.Atlas);
