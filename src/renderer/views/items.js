// Inventaire : tout le matériel, avec recherche et filtres
(function (A) {
  const STATUS_FILTERS = [
    ["", "Tout le matériel"], ["inuse", "En service"], ["stock", "En stock"],
    ["sold", "Vendu"], ["broken", "Hors service"], ["gifted", "Donné"],
  ];

  // Libellé de statut d'un matériel
  A.itemStatus = (i) => {
    if (i.status === "sold") return `<span class="badge good">Vendu ${i.sold_price != null ? A.money(i.sold_price) : ""}</span>`;
    if (i.status === "broken") return `<span class="badge bad">Hors service</span>`;
    if (i.status === "gifted") return `<span class="badge">Donné</span>`;
    return i.machine_name ? `<span class="badge accent">🖥️ ${A.esc(i.machine_name)}</span>` : `<span class="badge">En stock</span>`;
  };

  A.warrantyCell = (i) => {
    if (!i.warranty_end) return `<span class="muted">—</span>`;
    const today = A.today();
    if (i.status !== "owned") return `<span class="muted">${A.esc(A.fmtDate(i.warranty_end))}</span>`;
    if (i.warranty_end < today) return `<span class="muted">Expirée</span>`;
    const days = Math.ceil((new Date(i.warranty_end + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000);
    return `<span class="${days <= 90 ? "badge warn" : ""}">${A.esc(A.fmtDate(i.warranty_end))}</span>`;
  };

  A.itemsTable = (rows) => `
    <div style="overflow-x:auto"><table>
      <thead><tr><th>Matériel</th><th>Catégorie</th><th>Statut</th><th>Achat</th><th class="num">Prix</th><th>Garantie</th><th></th></tr></thead>
      <tbody>${rows.map((i) => `
        <tr data-id="${i.id}">
          <td class="item-name">${A.esc(i.name)}<small>${A.esc([i.brand, i.model].filter(Boolean).join(" ") || i.serial || "")}</small></td>
          <td>${A.catChip(i.category_name, i.category_emoji, i.category_color)}</td>
          <td>${A.itemStatus(i)}</td>
          <td class="muted">${A.esc(A.fmtDate(i.purchase_date))}</td>
          <td class="num money">${A.money(i.price)}</td>
          <td>${A.warrantyCell(i)}</td>
          <td class="actions" style="width:130px">
            <button class="icon-btn" data-edit aria-label="Modifier" title="Modifier">✏️</button>
            <button class="icon-btn" data-exit aria-label="${i.status === "owned" ? "Sortir de l'inventaire" : "Remettre en service"}" title="${i.status === "owned" ? "Vendu / HS / donné" : "Remettre en service"}">${i.status === "owned" ? "📤" : "↩️"}</button>
            <button class="icon-btn danger" data-del aria-label="Supprimer" title="Supprimer">🗑️</button>
          </td>
        </tr>`).join("")}</tbody>
    </table></div>`;

  A.bindItemsTable = (root, rows) => {
    root.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
      const it = rows.find((r) => r.id === Number(tr.dataset.id));
      A.$("[data-edit]", tr).onclick = () => A.openItemForm({ item: it });
      A.$("[data-exit]", tr).onclick = async () => {
        if (it.status === "owned") return A.openExitForm(it);
        await A.api("reownItem", it.id);
        A.toast("Remis en service");
        A.refresh();
      };
      A.$("[data-del]", tr).onclick = async () => {
        if (await A.confirm(`Supprimer « ${it.name} » définitivement ? Son historique d'installation sera aussi supprimé.`)) {
          await A.api("deleteItem", it.id);
          A.toast("Matériel supprimé");
          A.refresh();
        }
      };
    });
  };

  A.views.items = {
    async render(root) {
      const f = (A.state.itemFilter = A.state.itemFilter || { q: "", category_id: "", status: "" });
      root.innerHTML = `
        <div class="page-head"><h1>Inventaire</h1>
          <div class="head-actions"><button class="btn" id="export">Exporter en CSV</button><button class="btn primary" id="add-item">＋ Matériel</button></div></div>
        <section class="card">
          <div class="toolbar">
            <input type="search" id="q" placeholder="Rechercher : nom, marque, modèle, n° de série, vendeur, prix…" value="${A.esc(f.q)}" />
            <select id="cat"><option value="">Toutes les catégories</option>${A.state.categories.map((c) => `<option value="${c.id}" ${String(f.category_id) === String(c.id) ? "selected" : ""}>${A.esc(c.emoji)} ${A.esc(c.name)}</option>`).join("")}</select>
            <select id="status">${STATUS_FILTERS.map(([v, l]) => `<option value="${v}" ${f.status === v ? "selected" : ""}>${l}</option>`).join("")}</select>
          </div>
          <div id="results"></div>
        </section>`;

      A.$("#add-item", root).onclick = () => A.openItemForm();
      A.$("#export", root).onclick = async () => { if (await A.api("exportItemsCsv")) A.toast("Inventaire exporté"); };

      const out = A.$("#results", root), q = A.$("#q", root), cat = A.$("#cat", root), st = A.$("#status", root);
      let timer, seq = 0;
      const run = async () => {
        const mine = ++seq;
        f.q = q.value; f.category_id = cat.value; f.status = st.value;
        const rows = await A.api("listItems", { q: f.q, category_id: f.category_id || null, status: f.status });
        if (mine !== seq) return;
        if (!rows.length) {
          out.innerHTML = A.emptyState(f.q || f.category_id || f.status ? "Aucun matériel ne correspond à ces critères." : "Ton inventaire est vide.", f.q || f.category_id || f.status ? "" : "＋ Ajouter du matériel", "empty-add");
          const b = A.$("#empty-add", out); if (b) b.onclick = () => A.openItemForm();
          return;
        }
        const total = rows.reduce((s, r) => s + r.price, 0);
        out.innerHTML = `<div class="muted" style="margin-bottom:8px">${rows.length} matériel(s) · total <b class="money">${A.money(total)}</b></div>` + A.itemsTable(rows);
        A.bindItemsTable(out, rows);
      };
      q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 180); };
      cat.onchange = run; st.onchange = run;
      run();
    },
  };
})(window.Atlas);
