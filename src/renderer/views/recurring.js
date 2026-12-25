// Transactions récurrentes : loyer, salaire, abonnements… créées automatiquement à chaque échéance
(function (A) {
  const FREQ = { weekly: "Chaque semaine", monthly: "Chaque mois", quarterly: "Chaque trimestre", yearly: "Chaque année" };

  const status = (r) => (!r.active ? `<span class="badge">En pause</span>` : r.next_date ? `<span class="badge good">Active</span>` : `<span class="badge">Terminée</span>`);

  A.views.recurring = {
    async render(root) {
      const rows = await A.api("listRecurrences");
      const monthly = rows.filter((r) => r.active && r.next_date).reduce((t, r) => t + (r.type === "income" ? 1 : -1) * r.amount * { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }[r.frequency], 0);
      root.innerHTML = `
        <div class="page-head"><h1>Récurrences</h1><div class="head-actions"><button class="btn primary" id="add">＋ Récurrence</button></div></div>
        <section class="card">
          <div class="card-head"><h2>${rows.length} règle(s)</h2>
            ${rows.length ? `<span class="muted">Solde mensuel moyen des règles actives : <b class="${monthly >= 0 ? "pos" : ""}">${monthly >= 0 ? "+" : "−"} ${A.money(Math.abs(monthly))}</b></span>` : ""}</div>
          ${rows.length ? `<div style="overflow-x:auto"><table>
            <thead><tr><th>Description</th><th>Catégorie</th><th class="num">Montant</th><th>Fréquence</th><th>Prochaine date</th><th>Statut</th><th></th></tr></thead>
            <tbody>${rows.map((r) => `<tr data-id="${r.id}" ${r.active ? "" : 'style="opacity:.6"'}>
              <td class="item-name">${A.esc(r.description || "Sans description")}<small>Depuis le ${A.esc(A.fmtDate(r.start_date))}${r.end_date ? " jusqu'au " + A.esc(A.fmtDate(r.end_date)) : ""} · ${r.generated_count} transaction(s) créée(s)</small></td>
              <td>${r.type === "income" ? A.catChip("Revenu", "💼", A.cssVar("--accent")) : A.catChip(r.category_name, r.category_emoji, r.category_color)}</td>
              <td class="num ${r.type === "income" ? "pos" : ""}">${r.type === "income" ? "+" : "−"} ${A.money(r.amount)}</td>
              <td>${A.esc(FREQ[r.frequency])}</td>
              <td>${r.next_date ? A.esc(A.fmtDate(r.next_date)) : '<span class="muted">—</span>'}</td>
              <td>${status(r)}</td>
              <td class="actions" style="width:120px">
                <button class="icon-btn" data-edit title="Modifier" aria-label="Modifier">✏️</button>
                <button class="icon-btn" data-toggle title="${r.active ? "Mettre en pause" : "Reprendre"}" aria-label="${r.active ? "Mettre en pause" : "Reprendre"}">${r.active ? "⏸️" : "▶️"}</button>
                <button class="icon-btn danger" data-del title="Supprimer" aria-label="Supprimer">🗑️</button>
              </td></tr>`).join("")}</tbody></table></div>`
            : A.emptyState("Aucune récurrence. Ajoute ton salaire, ton loyer, tes abonnements : Astra créera chaque transaction à la bonne date, et les utilisera pour prévoir ta fin de mois.", "＋ Ajouter une récurrence", "empty-add")}
        </section>`;
      A.$("#add", root).onclick = () => A.openRecurrenceForm();
      const e = A.$("#empty-add", root); if (e) e.onclick = () => A.openRecurrenceForm();
      root.querySelectorAll("tbody tr").forEach((tr) => {
        const r = rows.find((x) => x.id === Number(tr.dataset.id));
        A.$("[data-edit]", tr).onclick = () => A.openRecurrenceForm(r);
        A.$("[data-toggle]", tr).onclick = async () => { await A.api("setRecurrenceActive", r.id, !r.active); A.toast(r.active ? "Récurrence mise en pause" : "Récurrence reprise"); A.refresh(); };
        A.$("[data-del]", tr).onclick = () => confirmDelete(r);
      });
    },
  };

  function confirmDelete(r) {
    A.openModal({
      title: "Supprimer la récurrence",
      html: `<p>Supprimer « ${A.esc(r.description || "cette récurrence")} » ? Aucune nouvelle transaction ne sera créée.</p>
        ${r.generated_count ? `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="rm-gen" style="width:auto" /> <span>Supprimer aussi les ${r.generated_count} transaction(s) déjà créée(s)</span></label>` : ""}
        <div class="modal-foot"><button class="btn" data-no>Annuler</button><button class="btn primary" data-yes>Supprimer</button></div>`,
      onMount(m, close) {
        A.$("[data-no]", m).onclick = close;
        A.$("[data-yes]", m).onclick = async () => {
          await A.api("deleteRecurrence", { id: r.id, remove_generated: !!(A.$("#rm-gen", m) && A.$("#rm-gen", m).checked) });
          close(); A.toast("Récurrence supprimée"); A.refresh();
        };
      },
    });
  }

  A.openRecurrenceForm = (rule = null) => {
    const editing = !!rule;
    let type = rule ? rule.type : "expense";
    const catOptions = A.state.categories.map((c) => `<option value="${c.id}" ${rule && rule.category_id === c.id ? "selected" : ""}>${A.esc(c.emoji)} ${A.esc(c.name)}</option>`).join("");
    A.openModal({
      title: editing ? "Modifier la récurrence" : "Nouvelle récurrence",
      html: `<form novalidate>
        <div class="segmented" role="group" aria-label="Type"><button type="button" data-type="expense">Dépense</button><button type="button" data-type="income">Revenu</button></div>
        <label class="field"><span>Description</span><input type="text" name="description" maxlength="200" placeholder="Ex. : Loyer, Salaire, Netflix…" value="${A.esc(rule ? rule.description : "")}" /></label>
        <div class="row">
          <label class="field"><span>Montant</span><input type="number" name="amount" min="0.01" step="0.01" placeholder="0,00" value="${rule ? rule.amount : ""}" /></label>
          <label class="field"><span>Fréquence</span><select name="frequency">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${(rule ? rule.frequency : "monthly") === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        </div>
        <label class="field" id="cat-field"><span>Catégorie</span><select name="category_id">${catOptions}</select></label>
        <div class="row">
          <label class="field"><span>Première date</span><input type="date" name="start_date" value="${A.esc(rule ? rule.start_date : A.today())}" /></label>
          <label class="field"><span>Dernière date (facultatif)</span><input type="date" name="end_date" value="${A.esc(rule && rule.end_date ? rule.end_date : "")}" /></label>
        </div>
        ${editing ? `<div class="hint">Les transactions déjà créées ne changent pas : la modification s'applique aux prochaines.</div>` : `
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="checkbox" name="backfill" checked style="width:auto" /> <span>Créer aussi les occurrences passées depuis la première date</span></label>`}
        <div class="form-error" role="alert"></div>
        <div class="modal-foot"><button type="button" class="btn" data-cancel>Annuler</button><button class="btn primary">${editing ? "Enregistrer" : "Ajouter"}</button></div>
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        const setType = (t) => {
          type = t;
          modal.querySelectorAll("[data-type]").forEach((b) => { b.classList.toggle("on", b.dataset.type === t); b.classList.toggle("exp", b.dataset.type === "expense"); });
          A.$("#cat-field", modal).hidden = t === "income";
        };
        setType(type);
        modal.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => setType(b.dataset.type)));
        A.$("[data-cancel]", modal).onclick = close;
        f.onsubmit = async (e) => {
          e.preventDefault();
          const amount = parseFloat(String(f.elements.amount.value).replace(",", "."));
          if (!(amount > 0)) return (A.$(".form-error", modal).textContent = "Saisis un montant supérieur à 0.");
          const data = {
            type, amount, description: f.elements.description.value, frequency: f.elements.frequency.value,
            category_id: type === "expense" ? f.elements.category_id.value || null : null,
            start_date: f.elements.start_date.value, end_date: f.elements.end_date.value || null,
          };
          try {
            if (editing) await A.api("updateRecurrence", rule.id, data);
            else await A.api("addRecurrence", { ...data, backfill: f.elements.backfill.checked });
            close(); A.toast(editing ? "Récurrence modifiée" : "Récurrence ajoutée"); A.refresh();
          } catch (err) { A.$(".form-error", modal).textContent = A.errMsg(err); }
        };
      },
    });
  };
})(window.Astra);
