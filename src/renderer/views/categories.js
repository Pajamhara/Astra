// Gestion des catégories de matériel
(function (A) {
  A.views.categories = {
    async render(root) {
      const cats = A.state.categories;
      root.innerHTML = `
        <div class="page-head"><h1>Catégories</h1></div>
        <section class="card">
          <div class="card-head"><h2>Catégories de matériel</h2><span class="muted">Une catégorie supprimée laisse son matériel « sans catégorie »</span></div>
          <table><thead><tr><th>Catégorie</th><th class="num">Matériels</th><th></th></tr></thead>
          <tbody>${cats.map((c) => `<tr data-id="${c.id}"><td>${A.catChip(c.name, c.emoji, c.color)}</td><td class="num">${c.item_count}</td>
            <td class="actions"><button class="icon-btn danger" data-del aria-label="Supprimer">🗑️</button></td></tr>`).join("")}</tbody></table>
        </section>
        <section class="card">
          <div class="card-head"><h2>Ajouter une catégorie</h2></div>
          <form id="cat-form" novalidate>
            <div class="row" style="align-items:end">
              <label class="field" style="max-width:90px"><span>Emoji</span><input type="text" name="emoji" maxlength="4" value="📦" /></label>
              <label class="field" style="flex:3"><span>Nom</span><input type="text" name="name" maxlength="40" placeholder="Ex. : Imprimante 3D" /></label>
              <label class="field" style="flex:none"><span>Couleur</span><input type="color" name="color" value="#a899ea" /></label>
              <label class="field" style="flex:none"><span>&nbsp;</span><button class="btn primary">Ajouter</button></label>
            </div>
            <div class="form-error" id="cat-error"></div>
          </form>
        </section>`;
      root.querySelectorAll("tbody tr").forEach((tr) => {
        const c = cats.find((x) => x.id === Number(tr.dataset.id));
        A.$("[data-del]", tr).onclick = async () => {
          if (await A.confirm(`Supprimer la catégorie « ${c.name} » ?`)) { await A.api("deleteCategory", c.id); A.refresh(); }
        };
      });
      A.$("#cat-form", root).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
          await A.api("addCategory", { name: f.elements.name.value, emoji: f.elements.emoji.value, color: f.elements.color.value });
          A.toast("Catégorie ajoutée");
          A.refresh();
        } catch (err) {
          A.$("#cat-error", root).textContent = /UNIQUE/.test(String(err.message)) ? "Une catégorie porte déjà ce nom." : A.errMsg(err);
        }
      };
    },
  };
})(window.Atlas);
