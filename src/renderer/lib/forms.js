// Formulaires (fenêtres modales) : matériel, machine, changement de composant, journal, sortie d'inventaire
(function (A) {
  const esc = A.esc;
  const num = (v) => {
    const n = parseFloat(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  const val = (f, k) => (f.elements[k] ? f.elements[k].value : "");

  const catOptions = (sel) =>
    `<option value="">Sans catégorie</option>` +
    A.state.categories.map((c) => `<option value="${c.id}" ${String(sel) === String(c.id) ? "selected" : ""}>${esc(c.emoji)} ${esc(c.name)}</option>`).join("");

  const machineOptions = (sel, none = "Aucune") =>
    `<option value="">${esc(none)}</option>` +
    A.state.machines.map((m) => `<option value="${m.id}" ${String(sel) === String(m.id) ? "selected" : ""}>${esc(m.name)}</option>`).join("");

  const fail = (modal, err) => (A.$(".form-error", modal).textContent = A.errMsg(err));
  const done = (msg) => { A.toast(msg); return A.refresh(); };

  /* ----- Champs d'un matériel (réutilisés dans plusieurs formulaires) ----- */
  const itemFields = (it = {}) => `
    <label class="field"><span>Nom</span><input type="text" name="name" maxlength="120" placeholder="Ex. : Ryzen 7 5800X3D" value="${esc(it.name || "")}" /></label>
    <div class="row">
      <label class="field"><span>Marque</span><input type="text" name="brand" maxlength="60" value="${esc(it.brand || "")}" /></label>
      <label class="field"><span>Modèle</span><input type="text" name="model" maxlength="80" value="${esc(it.model || "")}" /></label>
    </div>
    <div class="row">
      <label class="field"><span>Catégorie</span><select name="category_id">${catOptions(it.category_id)}</select></label>
      <label class="field"><span>N° de série</span><input type="text" name="serial" maxlength="80" value="${esc(it.serial || "")}" /></label>
    </div>
    <div class="row">
      <label class="field"><span>Date d'achat</span><input type="date" name="purchase_date" value="${esc(it.purchase_date || A.today())}" /></label>
      <label class="field"><span>Prix payé</span><input type="number" name="price" min="0" step="0.01" placeholder="0,00" value="${it.price ?? ""}" /></label>
    </div>
    <div class="row">
      <label class="field"><span>Vendeur</span><input type="text" name="vendor" maxlength="80" placeholder="Ex. : LDLC, Amazon…" value="${esc(it.vendor || "")}" /></label>
      <label class="field"><span>Fin de garantie</span><input type="date" name="warranty_end" value="${esc(it.warranty_end || "")}" /></label>
    </div>
    <label class="field"><span>Notes</span><textarea name="notes" maxlength="1000">${esc(it.notes || "")}</textarea></label>`;

  const readItem = (f) => ({
    name: val(f, "name"), brand: val(f, "brand"), model: val(f, "model"),
    category_id: val(f, "category_id") || null, serial: val(f, "serial"),
    purchase_date: val(f, "purchase_date"), price: num(val(f, "price")),
    vendor: val(f, "vendor"), warranty_end: val(f, "warranty_end") || null, notes: val(f, "notes"),
  });

  const footer = (label) =>
    `<div class="form-error" role="alert"></div>
     <div class="modal-foot"><button type="button" class="btn" data-cancel>Annuler</button><button class="btn primary">${label}</button></div>`;

  /* ================= Matériel ================= */
  A.openItemForm = ({ item = null, machine = null } = {}) => {
    A.openModal({
      title: item ? "Modifier le matériel" : "Ajouter du matériel",
      wide: true,
      html: `<form novalidate>
        ${itemFields(item || {})}
        ${item ? "" : `
        <label class="field"><span>Installer dans une machine (facultatif)</span>
          <select name="machine_id">${machineOptions(machine && machine.id)}</select></label>
        <label class="field" id="log-field" style="display:flex;align-items:center;gap:8px">
          <input type="checkbox" name="log" checked style="width:auto" /> <span style="margin:0">Inscrire cet ajout dans le journal de la machine</span></label>`}
        ${footer(item ? "Enregistrer" : "Ajouter")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        const logField = A.$("#log-field", modal);
        if (logField) {
          const sync = () => (logField.style.display = f.elements.machine_id.value ? "flex" : "none");
          f.elements.machine_id.onchange = sync;
          sync();
        }
        f.onsubmit = async (e) => {
          e.preventDefault();
          try {
            const data = readItem(f);
            if (item) await A.api("updateItem", item.id, data);
            else await A.api("addItem", { ...data, machine_id: val(f, "machine_id") || null, log: !!f.elements.log?.checked });
            close();
            await done(item ? "Matériel modifié" : "Matériel ajouté");
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };

  /* Sortie d'inventaire : vendu / hors service / donné */
  A.openExitForm = (item) => {
    A.openModal({
      title: `Sortir « ${item.name} » de l'inventaire`,
      html: `<form novalidate>
        <div class="radio-row">
          <label><input type="radio" name="status" value="sold" checked /> Vendu</label>
          <label><input type="radio" name="status" value="broken" /> Hors service</label>
          <label><input type="radio" name="status" value="gifted" /> Donné</label>
        </div>
        <div class="row">
          <label class="field"><span>Date</span><input type="date" name="date" value="${A.today()}" /></label>
          <label class="field" id="sold-field"><span>Prix de vente</span><input type="number" name="sold_price" min="0" step="0.01" placeholder="0,00" /></label>
        </div>
        ${footer("Confirmer")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        const sync = () => (A.$("#sold-field", modal).style.display = f.elements.status.value === "sold" ? "" : "none");
        f.querySelectorAll("[name=status]").forEach((r) => (r.onchange = sync));
        sync();
        f.onsubmit = async (e) => {
          e.preventDefault();
          try {
            await A.api("setItemExit", { item_id: item.id, status: f.elements.status.value, date: val(f, "date"), sold_price: num(val(f, "sold_price")) });
            close();
            await done("Matériel sorti de l'inventaire");
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };

  /* ================= Machine ================= */
  A.openMachineForm = (machine = null) => {
    A.openModal({
      title: machine ? "Modifier la machine" : "Nouvelle machine",
      html: `<form novalidate>
        <label class="field"><span>Nom</span><input type="text" name="name" maxlength="80" placeholder="Ex. : PC Gamer, Portable Dell…" value="${esc(machine ? machine.name : "")}" /></label>
        <div class="row">
          <label class="field"><span>Type</span><select name="kind">${A.state.meta.machineKinds.map((k) => `<option ${machine && machine.kind === k ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
          <label class="field"><span>Mise en service</span><input type="date" name="acquired_date" value="${esc((machine && machine.acquired_date) || "")}" /></label>
        </div>
        <label class="field"><span>Date de retrait (si elle n'est plus utilisée)</span><input type="date" name="retired_date" value="${esc((machine && machine.retired_date) || "")}" /></label>
        <label class="field"><span>Notes</span><textarea name="notes" maxlength="1000">${esc(machine ? machine.notes : "")}</textarea></label>
        ${footer(machine ? "Enregistrer" : "Créer")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        f.onsubmit = async (e) => {
          e.preventDefault();
          const data = { name: val(f, "name"), kind: val(f, "kind"), acquired_date: val(f, "acquired_date") || null, retired_date: val(f, "retired_date") || null, notes: val(f, "notes") };
          try {
            if (machine) await A.api("updateMachine", machine.id, data);
            else {
              const id = await A.api("addMachine", data);
              A.state.machineId = id;
              A.state.view = "machines";
            }
            close();
            await done(machine ? "Machine modifiée" : "Machine créée");
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };

  /* ================= Changement de composant (remplacer / ajouter / retirer) ================= */
  A.openChangeForm = async ({ machine, outItem = null, mode: initialMode = "new" }) => {
    const [detail, stock] = await Promise.all([A.api("getMachine", machine.id), A.api("listItems", { status: "stock" })]);
    const outOptions =
      `<option value="">— Aucun (simple ajout) —</option>` +
      detail.items.map((i) => `<option value="${i.id}" ${outItem && outItem.id === i.id ? "selected" : ""}>${esc(i.category_emoji || "")} ${esc(i.name)}</option>`).join("");

    A.openModal({
      title: `Changer un composant — ${machine.name}`,
      wide: true,
      html: `<form novalidate>
        <div class="row">
          <label class="field"><span>Date du changement</span><input type="date" name="date" value="${A.today()}" /></label>
          <label class="field"><span>Composant remplacé ou retiré</span><select name="out_item_id">${outOptions}</select></label>
        </div>
        <div id="sec-out" hidden>
          <div class="row">
            <label class="field"><span>Que devient l'ancien composant ?</span>
              <select name="out_outcome"><option value="stock">Gardé en stock</option><option value="sold">Vendu</option><option value="broken">Hors service</option><option value="gifted">Donné</option></select></label>
            <label class="field" id="sold-field"><span>Prix de vente</span><input type="number" name="out_sold_price" min="0" step="0.01" placeholder="0,00" /></label>
          </div>
        </div>
        <span class="sub">Nouveau composant</span>
        <div class="radio-row" style="margin-top:6px">
          <label><input type="radio" name="mode" value="new" checked /> Nouvel achat</label>
          <label><input type="radio" name="mode" value="stock" ${stock.length ? "" : "disabled"} /> Déjà en stock (${stock.length})</label>
          <label id="mode-none"><input type="radio" name="mode" value="none" /> Aucun (simple retrait)</label>
        </div>
        <div id="sec-new">${itemFields({ purchase_date: A.today() })}</div>
        <div id="sec-stock" hidden>
          <label class="field"><span>Matériel en stock</span>
            <select name="in_item_id">${stock.map((i) => `<option value="${i.id}">${esc(i.category_emoji || "")} ${esc(i.name)} — ${A.money(i.price)}</option>`).join("")}</select></label>
        </div>
        <label class="field"><span>Raison / notes (facultatif)</span><textarea name="reason" maxlength="1000" placeholder="Ex. : plus de performances en jeu, composant défaillant…"></textarea></label>
        ${footer("Enregistrer dans le journal")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        const sync = () => {
          const hasOut = !!f.elements.out_item_id.value;
          A.$("#sec-out", modal).hidden = !hasOut;
          A.$("#mode-none", modal).style.display = hasOut ? "" : "none";
          if (!hasOut && f.elements.mode.value === "none") f.querySelector("[name=mode][value=new]").checked = true;
          const mode = f.elements.mode.value;
          A.$("#sec-new", modal).hidden = mode !== "new";
          A.$("#sec-stock", modal).hidden = mode !== "stock";
          A.$("#sold-field", modal).style.display = f.elements.out_outcome.value === "sold" ? "" : "none";
        };
        f.querySelectorAll("select, [name=mode]").forEach((el) => (el.onchange = sync));
        const first = f.querySelector(`[name=mode][value=${initialMode}]`);
        if (first && !first.disabled) first.checked = true;
        sync();
        f.onsubmit = async (e) => {
          e.preventDefault();
          const mode = f.elements.mode.value;
          const payload = {
            machine_id: machine.id, date: val(f, "date"),
            out_item_id: val(f, "out_item_id") || null,
            out_outcome: val(f, "out_outcome"), out_sold_price: num(val(f, "out_sold_price")),
            reason: val(f, "reason"),
          };
          if (mode === "new") payload.new_item = readItem(f);
          if (mode === "stock") payload.in_item_id = val(f, "in_item_id") || null;
          try {
            await A.api("changeComponent", payload);
            close();
            await done("Changement enregistré dans le journal");
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };

  /* ================= Journal ================= */
  A.openEventForm = ({ event = null, machineId = null } = {}) => {
    const types = A.state.meta.eventTypes;
    A.openModal({
      title: event ? "Modifier l'entrée" : "Nouvelle entrée de journal",
      html: `<form novalidate>
        <div class="row">
          <label class="field"><span>Date</span><input type="date" name="date" value="${esc(event ? event.date : A.today())}" /></label>
          <label class="field"><span>Type</span><select name="type">${Object.entries(types).map(([k, v]) => `<option value="${k}" ${event && event.type === k ? "selected" : !event && k === "maintenance" ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        </div>
        <label class="field"><span>Machine</span><select name="machine_id">${machineOptions(event ? event.machine_id : machineId, "Aucune (général)")}</select></label>
        <label class="field"><span>Titre</span><input type="text" name="title" maxlength="160" placeholder="Ex. : Nettoyage, réinstallation de Windows…" value="${esc(event ? event.title : "")}" /></label>
        <label class="field"><span>Détails</span><textarea name="details" maxlength="1000">${esc(event ? event.details : "")}</textarea></label>
        <label class="field"><span>Coût (facultatif)</span><input type="number" name="cost" min="0" step="0.01" placeholder="0,00" value="${event && event.cost ? event.cost : ""}" /></label>
        ${footer(event ? "Enregistrer" : "Ajouter")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        f.onsubmit = async (e) => {
          e.preventDefault();
          const data = { date: val(f, "date"), type: val(f, "type"), machine_id: val(f, "machine_id") || null, title: val(f, "title"), details: val(f, "details"), cost: num(val(f, "cost")) };
          try {
            if (event) await A.api("updateEvent", event.id, data);
            else await A.api("addEvent", data);
            close();
            await done(event ? "Entrée modifiée" : "Entrée ajoutée");
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };
})(window.Atlas);
