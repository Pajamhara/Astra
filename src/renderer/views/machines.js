// Machines : liste, puis fiche détaillée (configuration actuelle, historique, journal)
(function (A) {
  const eventBadge = (t) => `<span class="badge accent">${A.esc(A.state.meta.eventTypes[t] || t)}</span>`;

  A.eventsList = (events, { showMachine = false } = {}) => `
    ${events.map((e) => `
      <div class="event" data-id="${e.id}">
        <div><b>${A.esc(A.fmtDate(e.date))}</b></div>
        <div><div class="title">${eventBadge(e.type)} ${A.esc(e.title)}</div>
          ${showMachine ? `<div class="sub">${A.esc(e.machine_name || "Général")}</div>` : ""}
          ${e.details ? `<div class="details">${A.esc(e.details)}</div>` : ""}</div>
        <div class="right">${e.cost > 0 ? `<div class="money">${A.money(e.cost)}</div>` : ""}
          <button class="icon-btn" data-edit aria-label="Modifier">✏️</button><button class="icon-btn danger" data-del aria-label="Supprimer">🗑️</button></div>
      </div>`).join("")}`;

  A.bindEvents = (root, events) => {
    root.querySelectorAll(".event[data-id]").forEach((el) => {
      const ev = events.find((x) => x.id === Number(el.dataset.id));
      A.$("[data-edit]", el).onclick = () => A.openEventForm({ event: ev });
      A.$("[data-del]", el).onclick = async () => {
        if (await A.confirm(`Supprimer l'entrée « ${ev.title} » du journal ?`)) { await A.api("deleteEvent", ev.id); A.refresh(); }
      };
    });
  };

  A.views.machines = {
    async render(root) {
      if (A.state.machineId) {
        try { return await renderDetail(root, A.state.machineId); }
        catch { A.state.machineId = null; } // machine supprimée : retour à la liste
      }
      const ms = A.state.machines;
      root.innerHTML = `
        <div class="page-head"><h1>Machines</h1><div class="head-actions"><button class="btn primary" id="add-machine">＋ Machine</button></div></div>
        ${ms.length ? `<div class="machine-grid">${ms.map((m) => `
          <button class="card machine-card ${m.retired_date ? "retired" : ""}" data-id="${m.id}">
            <h3>${A.esc(m.name)}</h3>
            <span class="badge">${A.esc(m.kind)}</span> ${m.retired_date ? `<span class="badge warn">Retirée le ${A.esc(A.fmtDate(m.retired_date))}</span>` : ""}
            <div class="sub" style="margin-top:8px">${m.acquired_date ? `En service depuis ${A.esc(A.since(m.acquired_date))}` : "Date de mise en service non renseignée"}</div>
            <div class="stats">
              <div><div class="l">Configuration actuelle</div><div class="v money">${A.money(m.current_cost)}</div></div>
              <div><div class="l">Total investi</div><div class="v money">${A.money(m.total_invested)}</div></div>
              <div><div class="l">Composants</div><div class="v">${m.item_count}</div></div>
              <div><div class="l">Dernier changement</div><div class="v">${m.last_event ? A.esc(A.fmtDate(m.last_event)) : "—"}</div></div>
            </div>
          </button>`).join("")}</div>`
        : `<section class="card">${A.emptyState("Aucune machine pour l'instant.", "＋ Créer une machine", "empty-add")}</section>`}`;
      A.$("#add-machine", root).onclick = () => A.openMachineForm();
      const e = A.$("#empty-add", root); if (e) e.onclick = () => A.openMachineForm();
      root.querySelectorAll(".machine-card").forEach((c) => (c.onclick = () => { A.state.machineId = Number(c.dataset.id); A.state.machineTab = "config"; A.refresh(); }));
    },
  };

  async function renderDetail(root, id) {
    const d = await A.api("getMachine", id);
    const m = d.machine;
    const tab = A.state.machineTab;
    root.innerHTML = `
      <button class="btn small back" id="back">← Machines</button>
      <div class="page-head">
        <div><h1>${A.esc(m.name)}</h1>
          <div class="sub"><span class="badge">${A.esc(m.kind)}</span> ${m.retired_date ? `<span class="badge warn">Retirée le ${A.esc(A.fmtDate(m.retired_date))}</span>` : ""} ${m.acquired_date ? `En service depuis ${A.esc(A.since(m.acquired_date))} (${A.esc(A.fmtDate(m.acquired_date))})` : ""}</div></div>
        <div class="head-actions">
          <button class="btn primary" id="change">🔄 Changer un composant</button>
          <button class="btn" id="add-event">＋ Entrée de journal</button>
          <button class="btn" id="edit">Modifier</button>
          <button class="btn danger" id="delete">Supprimer</button>
        </div>
      </div>
      ${m.notes ? `<p class="muted" style="white-space:pre-wrap">${A.esc(m.notes)}</p>` : ""}
      <div class="kpis four">
        <div class="kpi money"><div class="label">Configuration actuelle</div><div class="value">${A.money(d.currentCost)}</div><div class="sub">${d.items.length} composant(s)</div></div>
        <div class="kpi money"><div class="label">Total investi</div><div class="value">${A.money(d.totalInvested)}</div><div class="sub">tous composants ayant servi</div></div>
        <div class="kpi"><div class="label">Frais annexes</div><div class="value">${A.money(d.extraCosts)}</div><div class="sub">réparations, entretien…</div></div>
        <div class="kpi"><div class="label">Âge</div><div class="value" style="font-size:20px">${m.acquired_date ? A.esc(A.since(m.acquired_date)) : "—"}</div><div class="sub">&nbsp;</div></div>
      </div>
      <div class="tabs" role="tablist">${[["config", "Configuration actuelle"], ["history", "Historique"], ["journal", "Journal"]].map(([k, l]) => `<button role="tab" data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>
      <section class="card" id="tab-body"></section>`;

    A.$("#back", root).onclick = () => { A.state.machineId = null; A.refresh(); };
    A.$("#change", root).onclick = () => A.openChangeForm({ machine: m });
    A.$("#add-event", root).onclick = () => A.openEventForm({ machineId: m.id });
    A.$("#edit", root).onclick = () => A.openMachineForm(m);
    A.$("#delete", root).onclick = async () => {
      if (await A.confirm(`Supprimer la machine « ${m.name} » ? Ses composants restent dans l'inventaire (en stock) ; son journal est conservé.`)) {
        await A.api("deleteMachine", m.id);
        A.state.machineId = null;
        A.toast("Machine supprimée");
        A.refresh();
      }
    };
    root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { A.state.machineTab = b.dataset.tab; A.refresh(); }));

    const body = A.$("#tab-body", root);
    if (tab === "config") await tabConfig(body, m, d);
    else if (tab === "history") await tabHistory(body, m);
    else await tabJournal(body, m);
  }

  async function tabConfig(body, m, d) {
    if (!d.items.length) {
      body.innerHTML = A.emptyState("Aucun composant installé dans cette machine.", "＋ Ajouter un composant", "empty-add");
      A.$("#empty-add", body).onclick = () => A.openItemForm({ machine: m });
      return;
    }
    body.innerHTML = `
      <div class="card-head"><h2>Composants installés</h2><button class="btn small" id="add-comp">＋ Ajouter du matériel</button></div>
      <div style="overflow-x:auto"><table>
        <thead><tr><th>Composant</th><th>Installé depuis</th><th>Garantie</th><th class="num">Prix</th><th></th></tr></thead>
        <tbody>${d.items.map((i) => `
          <tr data-id="${i.id}">
            <td>${A.catChip(i.category_name, i.category_emoji, i.category_color)}<div class="item-name" style="margin-top:4px">${A.esc(i.name)}<small>${A.esc([i.brand, i.model].filter(Boolean).join(" "))}</small></div></td>
            <td class="muted">${A.esc(A.fmtDate(i.installed_since))}<div class="sub">${A.esc(A.since(i.installed_since))}</div></td>
            <td>${A.warrantyCell(i)}</td>
            <td class="num money">${A.money(i.price)}</td>
            <td class="actions" style="width:130px">
              <button class="icon-btn" data-edit title="Modifier" aria-label="Modifier">✏️</button>
              <button class="icon-btn" data-replace title="Remplacer" aria-label="Remplacer">🔄</button>
              <button class="icon-btn danger" data-remove title="Retirer de la machine" aria-label="Retirer">➖</button>
            </td>
          </tr>`).join("")}
          <tr class="total"><td colspan="3">Total de la configuration</td><td class="num money">${A.money(d.currentCost)}</td><td></td></tr>
        </tbody></table></div>`;
    A.$("#add-comp", body).onclick = () => A.openItemForm({ machine: m });
    body.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
      const it = d.items.find((x) => x.id === Number(tr.dataset.id));
      A.$("[data-edit]", tr).onclick = () => A.openItemForm({ item: it });
      A.$("[data-replace]", tr).onclick = () => A.openChangeForm({ machine: m, outItem: it });
      A.$("[data-remove]", tr).onclick = () => A.openChangeForm({ machine: m, outItem: it, mode: "none" });
    });
  }

  async function tabHistory(body, m) {
    const history = await A.api("machineHistory", m.id);
    if (!history.length) { body.innerHTML = A.emptyState("Pas encore d'historique : il se construit à partir des composants installés et des changements."); return; }
    const line = (a, cls) => `<div class="tl-line ${cls}"><span>${A.esc(a.category_emoji || "📦")} ${A.esc(a.name)}</span><span class="money sub">${A.money(a.price)}</span></div>`;
    body.innerHTML = `
      <div class="card-head"><h2>Configuration à une date donnée</h2></div>
      <div class="toolbar" style="align-items:center"><input type="date" id="at" value="${A.today()}" style="max-width:200px" /><span class="muted">Choisis une date pour voir ce qu'il y avait dans la machine.</span></div>
      <div id="at-result" style="margin-bottom:20px"></div>
      <div class="card-head"><h2>Changements de configuration</h2></div>
      <div class="timeline">${history.map((h) => `
        <div class="tl-entry">
          <div class="tl-date">${A.esc(A.fmtDate(h.date))}</div>
          <div>${h.added.map((a) => line(a, "add")).join("")}${h.removed.map((a) => line(a, "rem")).join("")}
            <div class="tl-foot">Ensuite : ${h.count} composant(s), configuration à <span class="money">${A.money(h.cost)}</span></div></div>
        </div>`).join("")}</div>`;
    const show = async () => {
      const date = A.$("#at", body).value;
      if (!date) return;
      const c = await A.api("configAt", m.id, date);
      A.$("#at-result", body).innerHTML = c.items.length
        ? `<table><tbody>${c.items.map((i) => `<tr><td>${A.catChip(i.category_name, i.category_emoji, i.category_color)}</td><td>${A.esc(i.name)}</td><td class="num money">${A.money(i.price)}</td></tr>`).join("")}
            <tr class="total"><td colspan="2">Total au ${A.esc(A.fmtDate(date))}</td><td class="num money">${A.money(c.cost)}</td></tr></tbody></table>`
        : `<div class="empty" style="padding:16px">Aucun composant installé à cette date.</div>`;
    };
    A.$("#at", body).onchange = show;
    show();
  }

  async function tabJournal(body, m) {
    const events = await A.api("listEvents", { machine_id: m.id });
    body.innerHTML = events.length
      ? `<div class="card-head"><h2>Journal de la machine</h2></div>${A.eventsList(events)}`
      : A.emptyState("Aucune entrée pour cette machine.", "＋ Ajouter une entrée", "empty-add");
    if (events.length) A.bindEvents(body, events);
    else A.$("#empty-add", body).onclick = () => A.openEventForm({ machineId: m.id });
  }
})(window.Atlas);
