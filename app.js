(() => {
  const cfg = window.AD_CONFIG || {};
  const sb = window.supabase?.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);

  const STORAGE_KEY = "ad_site_measure_state_v1";
  let sessionUser = null;
  let profile = { role: "supervisor", full_name: "" };
  let activeOwnerId = null;
  let editingRowId = null;

  const UNIT_FIELDS = {
    m2: ["count", "length", "width"],
    m1: ["count", "length"],
    m3: ["count", "length", "width", "height"],
    count: ["count"], lump: ["count"], day: ["count"], hour: ["count"],
    trip: ["count"], pct: ["count"], sar: ["count"], ton: ["count"], kg: ["count"]
  };

  let state = {
    recordId: null,
    project: "فيلا ابو خالد . المعيصم",
    item: "أعمال تبليط",
    contractor: "هاني البنا",
    activity: "أعمال تبليط أرضيات 120×60",
    unit: "m2",
    rows: [
      { id: crypto.randomUUID(), floor: "", section: "", place: "الغرف", count: 1, length: 1, width: 32.25, height: 1, pct: 80, notes: "" }
    ]
  };

  const $ = (id) => document.getElementById(id);

  function saveLocal() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ownerId: activeOwnerId, state }));
  }

  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (raw?.state) state = raw.state;
    } catch (_) {}
  }

  function calcRowTotal(r) {
    const active = UNIT_FIELDS[state.unit] || ["count"];
    const c = Number(r.count) || 0;
    const l = active.includes("length") ? (Number(r.length) || 0) : 1;
    const w = active.includes("width") ? (Number(r.width) || 0) : 1;
    const h = active.includes("height") ? (Number(r.height) || 0) : 1;
    return c * l * w * h;
  }

  function calcRowDone(r) {
    return calcRowTotal(r) * ((Number(r.pct) || 0) / 100);
  }

  function render() {
    $("meta-project").value = state.project;
    $("meta-item").value = state.item;
    $("meta-contractor").value = state.contractor;
    $("activity-name").value = state.activity;
    $("activity-unit").value = state.unit;

    const tbody = $("rows-tbody");
    tbody.innerHTML = "";
    let sumTotal = 0;
    let sumDone = 0;

    for (const r of state.rows) {
      const total = calcRowTotal(r);
      const done = calcRowDone(r);
      sumTotal += total;
      sumDone += done;

      const tr = document.createElement("tr");
      tr.className = "compact-row";
      tr.innerHTML = `
        <td>${r.floor || "-"}</td>
        <td>${r.section || "-"}</td>
        <td>${r.place || "-"}</td>
        <td>${total.toFixed(2)}</td>
        <td>${Number(r.pct || 0).toFixed(0)}%</td>
        <td>${done.toFixed(2)}</td>
        <td>${r.notes || ""}</td>
      `;
      tr.addEventListener("click", () => openEditor(r.id));
      tbody.appendChild(tr);
    }

    $("sum-total").textContent = sumTotal.toFixed(2);
    $("sum-done").textContent = sumDone.toFixed(2);
    const weightedPct = sumTotal !== 0 ? (sumDone / sumTotal) * 100 : 0;
    $("summary-pct").value = weightedPct.toFixed(1);
    saveLocal();
  }

  function applyUnitVisibility() {
    const active = UNIT_FIELDS[state.unit] || ["count"];
    document.querySelectorAll("[data-unit-field]").forEach((el) => {
      const key = el.getAttribute("data-unit-field");
      el.classList.toggle("hidden", !active.includes(key));
    });
  }

  function openEditor(rowId) {
    const row = state.rows.find((x) => x.id === rowId);
    if (!row) return;
    editingRowId = rowId;
    applyUnitVisibility();

    $("ed-floor").value = row.floor || "";
    $("ed-section").value = row.section || "";
    $("ed-place").value = row.place || "";
    $("ed-count").value = row.count ?? 1;
    $("ed-length").value = row.length ?? 1;
    $("ed-width").value = row.width ?? 1;
    $("ed-height").value = row.height ?? 1;
    $("ed-pct").value = row.pct ?? 80;
    $("ed-notes").value = row.notes || "";

    $("editor-backdrop").classList.remove("hidden");
    const first = $("ed-floor");
    first.focus();
  }

  function closeEditor(save = true) {
    if (save && editingRowId) {
      const row = state.rows.find((x) => x.id === editingRowId);
      if (row) {
        row.floor = $("ed-floor").value.trim();
        row.section = $("ed-section").value.trim();
        row.place = $("ed-place").value.trim();
        row.count = parseFloat($("ed-count").value) || 0;
        row.length = parseFloat($("ed-length").value) || 0;
        row.width = parseFloat($("ed-width").value) || 0;
        row.height = parseFloat($("ed-height").value) || 0;
        row.pct = parseFloat($("ed-pct").value) || 0;
        row.notes = $("ed-notes").value.trim();
      }
      render();
      syncToCloud().catch(() => {});
    }
    editingRowId = null;
    $("editor-backdrop").classList.add("hidden");
  }

  document.querySelectorAll('input[inputmode="decimal"]').forEach((inp) => {
    inp.addEventListener("focus", () => inp.select());
  });

  const navInputs = Array.from(document.querySelectorAll("[data-nav]")).sort(
    (a, b) => Number(a.dataset.nav) - Number(b.dataset.nav)
  );
  navInputs.forEach((inp) => {
    inp.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const activeList = navInputs.filter((el) => {
        const wrap = el.closest("[data-unit-field]");
        return !wrap || !wrap.classList.contains("hidden");
      });
      const pos = activeList.indexOf(inp);
      if (pos >= 0 && pos < activeList.length - 1) {
        activeList[pos + 1].focus();
      } else {
        closeEditor(true);
      }
    });
  });

  $("summary-pct").addEventListener("change", (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isNaN(val)) return;
    state.rows.forEach((r) => { r.pct = val; });
    render();
    syncToCloud().catch(() => {});
  });

  document.querySelectorAll(".mic-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return alert("المتصفح لا يدعم الإدخال الصوتي المباشر.");
      const rec = new SR();
      rec.lang = "ar-SA";
      rec.onresult = (ev) => {
        const txt = ev.results[0][0].transcript;
        const target = $(btn.dataset.target);
        target.value = (target.value ? target.value + " " : "") + txt;
      };
      rec.start();
    });
  });

  $("btn-deduct").addEventListener("click", () => {
    const c = parseFloat($("ed-count").value) || 1;
    $("ed-count").value = (-Math.abs(c)).toString();
    if (!$("ed-notes").value.trim()) $("ed-notes").value = "خصم فتحات";
  });

  $("btn-delete-row").addEventListener("click", () => {
    if (!editingRowId) return;
    state.rows = state.rows.filter((x) => x.id !== editingRowId);
    closeEditor(false);
    render();
    syncToCloud().catch(() => {});
  });

  $("btn-save-row").addEventListener("click", () => closeEditor(true));
  $("btn-close-editor").addEventListener("click", () => closeEditor(false));

  $("btn-add-row").addEventListener("click", () => {
    const lastPct = state.rows[state.rows.length - 1]?.pct ?? 80;
    const newRow = {
      id: crypto.randomUUID(),
      floor: "", section: "", place: "",
      count: 1, length: 1, width: 1, height: 1,
      pct: lastPct, notes: ""
    };
    state.rows.push(newRow);
    render();
    openEditor(newRow.id);
  });

  ["meta-project", "meta-item", "meta-contractor", "activity-name"].forEach((id) => {
    $(id).addEventListener("change", () => {
      state.project = $("meta-project").value.trim();
      state.item = $("meta-item").value;
      state.contractor = $("meta-contractor").value.trim();
      state.activity = $("activity-name").value.trim();
      saveLocal();
      syncToCloud().catch(() => {});
    });
  });

  $("activity-unit").addEventListener("change", (e) => {
    state.unit = e.target.value;
    render();
    syncToCloud().catch(() => {});
  });

  $("btn-export").addEventListener("click", async () => {
    const aoa = [
      ["الدور", "القسم", "المكان", "الكمية الكلية", "نسبة الإنجاز %", "كمية الإنجاز", "ملاحظات"],
      ...state.rows.map((r) => [
        r.floor, r.section, r.place,
        Number(calcRowTotal(r).toFixed(2)),
        Number(r.pct || 0),
        Number(calcRowDone(r).toFixed(2)),
        r.notes
      ])
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "حصر");
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const fileName = `${state.project} - ${state.contractor}.xlsx`.replace(/[\\/:*?"<>|]/g, "_");
    const file = new File([buf], fileName, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: fileName });
    } else {
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url; a.download = fileName; a.click();
      URL.revokeObjectURL(url);
    }
  });

  async function syncToCloud() {
    if (!sb || !sessionUser || !activeOwnerId) return;
    $("sync-status").textContent = "جاري المزامنة...";
    const rowData = {
      owner_id: activeOwnerId,
      project_name: state.project,
      item_name: state.item,
      contractor_name: state.contractor,
      payload: state,
      updated_at: new Date().toISOString()
    };
    if (state.recordId) {
      await sb.from("measurements").update(rowData).eq("id", state.recordId);
    } else {
      const { data } = await sb.from("measurements").insert(rowData).select("id").single();
      if (data) state.recordId = data.id;
    }
    saveLocal();
    $("sync-status").textContent = "تمت المزامنة";
  }

  async function loadMeasurementsForOwner(ownerId) {
    activeOwnerId = ownerId;
    const { data } = await sb
      .from("measurements")
      .select("*")
      .eq("owner_id", ownerId)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (data && data.length) {
      state = { ...data[0].payload, recordId: data[0].id };
    } else {
      state.recordId = null;
    }
    render();
  }

  async function initSession(session) {
    sessionUser = session?.user || null;
    if (!sessionUser) {
      $("app-view").classList.add("hidden");
      $("auth-view").classList.remove("hidden");
      return;
    }
    $("auth-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");

    const { data: prof } = await sb
      .from("profiles")
      .select("role, full_name")
      .eq("id", sessionUser.id)
      .single();

    profile = prof || { role: "supervisor", full_name: sessionUser.email };
    $("role-badge").textContent = profile.role === "admin" ? "أدمن" : "مراقب";

    if (profile.role === "admin") {
      const { data: users } = await sb.from("profiles").select("id, full_name, role");
      const sel = $("admin-supervisor-select");
      sel.innerHTML = "";
      (users || []).forEach((u) => {
        const opt = document.createElement("option");
        opt.value = u.id;
        opt.textContent = `${u.full_name} (${u.role})`;
        sel.appendChild(opt);
      });
      sel.classList.remove("hidden");
      sel.value = sessionUser.id;
      sel.onchange = () => loadMeasurementsForOwner(sel.value);
    }

    await loadMeasurementsForOwner(sessionUser.id);
  }

$("btn-login").addEventListener("click", async () => {
    const msg = $("auth-msg");
    msg.textContent = "جاري الدخول...";
    if (!sb) {
      msg.textContent = "خطأ: مكتبة Supabase أو ملف config.js غير محمّل!";
      return;
    }
    try {
      const { data, error } = await sb.auth.signInWithPassword({
        email: $("login-email").value.trim(),
        password: $("login-password").value
      });
      if (error) {
        msg.textContent = error.message;
      } else if (data?.session) {
        msg.textContent = "";
        await initSession(data.session);
      }
    } catch (e) {
      msg.textContent = "خطأ غير متوقع: " + e.message;
    }
  });

  $("btn-logout").addEventListener("click", async () => {
    if (sb) await sb.auth.signOut();
  });

  $("btn-sync").addEventListener("click", () => syncToCloud());

  loadLocal();
  if (sb) {
    sb.auth.getSession().then(({ data }) => initSession(data.session));
    sb.auth.onAuthStateChange((_ev, session) => initSession(session));
  } else {
    render();
  }
})();
