// Journal global : tous les changements, réparations et entretiens
(function (A) {
  A.views.journal = {
    async render(root) {
      const f = (A.state.journalFilter = A.state.journalFilter || { machine_id: "", type: "" });
      root.innerHTML = `
        <div class="page-head"><h1>Journal</h1><div class="head-actions"><button class="btn primary" id="add">＋ Entrée</button></div></div>
        <section class="card">
          <div class="toolbar">
            <select id="machine"><option value="">Toutes les machines</option>${A.state.machines.map((m) => `<option value="${m.id}" ${String(f.machine_id) === String(m.id) ? "selected" : ""}>${A.esc(m.name)}</option>`).join("")}</select>
            <select id="type"><option value="">Tous les types</option>${Object.entries(A.state.meta.eventTypes).map(([k, v]) => `<option value="${k}" ${f.type === k ? "selected" : ""}>${A.esc(v)}</option>`).join("")}</select>
          </div>
          <div id="list"></div>
        </section>`;
      A.$("#add", root).onclick = () => A.openEventForm({ machineId: f.machine_id || null });
      const list = A.$("#list", root);
      const run = async () => {
        f.machine_id = A.$("#machine", root).value; f.type = A.$("#type", root).value;
        const events = await A.api("listEvents", { machine_id: f.machine_id || null, type: f.type || null });
        if (!events.length) { list.innerHTML = A.emptyState("Aucune entrée. Le journal se remplit automatiquement quand tu changes un composant d'une machine."); return; }
        const cost = events.reduce((s, e) => s + e.cost, 0);
        list.innerHTML = `<div class="muted" style="margin-bottom:6px">${events.length} entrée(s)${cost ? ` · coûts associés <b class="money">${A.money(cost)}</b>` : ""}</div>` + A.eventsList(events, { showMachine: true });
        A.bindEvents(list, events);
      };
      A.$("#machine", root).onchange = run; A.$("#type", root).onchange = run;
      run();
    },
  };
})(window.Atlas);
