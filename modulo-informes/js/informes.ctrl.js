// =====================================================================
// ARCHIVO: modulo-informes/js/informes.ctrl.js
// KPIs Gerenciales, Radar de Precaución, Control ATP e Informe CL-OP-0045
// =====================================================================
import { supabase } from "../../core/supabaseClient.js";
import { obtenerSesionActiva, homologarRol } from "../../core/router.js";

const COLUMNAS_MODELO = {
  BANOS: [
    { key: "inodoro", label: "INODORO" }, { key: "urinario", label: "URINARIO" }, { key: "lavamanos", label: "LAVAMANOS" },
    { key: "paredes_d_b", label: "PAREDES DIVISORIAS" }, { key: "espejos", label: "ESPEJOS" }, { key: "pisos", label: "PISOS" },
    { key: "paredes", label: "PAREDES" }, { key: "techos", label: "TECHOS" }, { key: "puertas", label: "PUERTAS" },
    { key: "ventanas", label: "VENTANAS" }, { key: "control_p", label: "CONTROL PAPEL H" }, { key: "control_t", label: "CONTROL PAPEL T" },
    { key: "dispensadores", label: "DISPENSADORES" }
  ],
  CRITICA: [
    { key: "techos", label: "TECHOS" }, { key: "paredes", label: "PAREDES" }, { key: "pisos", label: "PISOS" },
    { key: "lavamanos", label: "LAVAMANOS" }, { key: "cielitica", label: "LÁMPARA CIELÍTICA" }, { key: "puertas", label: "PUERTAS" },
    { key: "vidrios", label: "VIDRIOS" }, { key: "camillas", label: "CAMILLAS" }, { key: "mobiliario", label: "MESAS MAYO / CARROS" },
    { key: "banos", label: "BATERÍA SANITARIA" }, { key: "dispensadores", label: "DISPENSADORES" }, { key: "sillas", label: "SILLAS" }
  ],
  SEMICRITICA: [
    { key: "techos", label: "TECHOS" }, { key: "paredes", label: "PAREDES" }, { key: "pisos", label: "PISOS" },
    { key: "lavamanos", label: "LAVAMANOS" }, { key: "ventanas", label: "VENTANAS" }, { key: "puertas", label: "PUERTAS" },
    { key: "vidrios", label: "VIDRIOS" }, { key: "camillas", label: "CAMILLAS" }, { key: "mobiliario", label: "MOBILIARIO" },
    { key: "banos", label: "BAÑO ANEXO" }, { key: "dispensadores", label: "DISPENSADORES" }, { key: "sillas", label: "SILLAS" }
  ],
  NOCRITICA: [
    { key: "techos", label: "TECHOS" }, { key: "paredes", label: "PAREDES" }, { key: "pisos", label: "PISOS" },
    { key: "lavamanos", label: "LAVAMANOS" }, { key: "ventanas", label: "VENTANAS" }, { key: "puertas", label: "PUERTAS" },
    { key: "vidrios", label: "VIDRIOS" }, { key: "mobiliario", label: "MOBILIARIO" }, { key: "dispensadores", label: "DISPENSADORES" },
    { key: "sillas", label: "SILLAS" }
  ]
};

let listaContratos = [];
let areasContratoActual = [];
let registrosMesActual = [];
let registrosAtpMesActual = [];
let fotosLocalesInforme = []; // [{ dataUrl, pie }] máx 8, solo en RAM

let chartArea = null, chartAux = null, chartSup = null, chartTerm = null;
let chartAtpPuntos = null, chartAtpAreas = null;
let mapaContratosPorSupervisor = {}; // { supervisor_id: Set([contrato_id, ...]) } 
let listaSupervisoresGer = [];
let supGerDT = [], supGerChk = [], supGerNov = [], supGerExt = [];
document.addEventListener("DOMContentLoaded", async () => {
  const sesion = obtenerSesionActiva();
  if (!sesion || homologarRol(sesion.rol) !== "CONTROL") {
    alert("⛔ Acceso exclusivo para el rol CONTROL TOTAL.");
    window.location.href = "../../index.html";
    return;
  }

  document.getElementById("lblUsuarioInformes").innerText = `👤 ${sesion.nombre} (${sesion.rol})`;
  const hoy = new Date();
  document.getElementById("infSelMes").value = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;

  document.getElementById("btnVolverHub").addEventListener("click", () => {
    sessionStorage.setItem("erp_vista_activa", "HUB_PRINCIPAL");
    window.location.href = "../../index.html";
  });

  document.getElementById("btnSelTodosContratos").addEventListener("click", () => {
    document.querySelectorAll(".chk-contrato-inf").forEach(cb => { cb.checked = true; });
    actualizarTextoBotonContratos();
    cargarDatosMensuales();
  });
  document.getElementById("btnLimpiarContratos").addEventListener("click", () => {
    document.querySelectorAll(".chk-contrato-inf").forEach(cb => { cb.checked = false; });
    actualizarTextoBotonContratos();
  });
  document.getElementById("infSelMes").addEventListener("change", cargarDatosMensuales);
  document.getElementById("btnCargarInforme").addEventListener("click", cargarDatosMensuales);
  document.getElementById("infFiltroSupervisorGlobal")?.addEventListener("change", alCambiarSupervisorGlobal);
  document.getElementById("infFiltroPiso").addEventListener("change", poblarComboAreasVista);
  document.getElementById("infFiltroArea").addEventListener("change", renderizarTablaAreaIndividual);
  document.getElementById("radarSelSupervisor").addEventListener("change", renderizarRadarPrecaucion);
  document.getElementById("filtroEstadoAtp").addEventListener("change", renderizarTablaHisopadosAtp);

  document.getElementById("btnExportarPDFMasivo").addEventListener("click", exportarPDFConsolidadoMes);
  document.getElementById("btnExportarExcelMasivo").addEventListener("click", exportarExcelConsolidadoMes);
  document.getElementById("btnExportarExcelAtp").addEventListener("click", exportarExcelAtpMes);

  document.getElementById("inputFotosLocales").addEventListener("change", manejarSeleccionFotosLocales);
  document.getElementById("btnLimpiarFotosLocales").addEventListener("click", () => {
    fotosLocalesInforme = [];
    document.getElementById("inputFotosLocales").value = "";
    renderizarPreviewFotosLocales();
  });
  document.getElementById("btnEmitirInformeGerencial").addEventListener("click", emitirInformeGerencialPDF);
const hoyISO = hoy.toISOString().split("T")[0];
  if (document.getElementById("supGerFecha")) document.getElementById("supGerFecha").value = hoyISO;
  if (document.getElementById("supGerMes")) document.getElementById("supGerMes").value = hoyISO.slice(0, 7);

  document.getElementById("supGerSupervisor")?.addEventListener("change", () => {
    poblarContratosSupGer();
    cargarDatosSupervisionGerencial();
  });
  document.getElementById("supGerContrato")?.addEventListener("change", cargarDatosSupervisionGerencial);
  document.getElementById("supGerPeriodo")?.addEventListener("change", () => {
    const esMes = document.getElementById("supGerPeriodo").value === "MENSUAL";
    document.getElementById("supGerFecha").style.display = esMes ? "none" : "block";
    document.getElementById("supGerMes").style.display = esMes ? "block" : "none";
    cargarDatosSupervisionGerencial();
  });
  document.getElementById("supGerFecha")?.addEventListener("change", cargarDatosSupervisionGerencial);
  document.getElementById("supGerMes")?.addEventListener("change", cargarDatosSupervisionGerencial);
  document.getElementById("btnCargarSupGer")?.addEventListener("click", cargarDatosSupervisionGerencial);
  document.getElementById("btnTabSupervisionGerencial")?.addEventListener("shown.bs.tab", cargarDatosSupervisionGerencial);

  document.getElementById("btnPdfSupConsolidado")?.addEventListener("click", () => emitirPdfSupervisionGerencial("CONSOLIDADO"));
  document.querySelectorAll("[data-pdf-sup]").forEach(btn => {
    btn.addEventListener("click", () => emitirPdfSupervisionGerencial(btn.getAttribute("data-pdf-sup")));
  });
  await cargarContratos();
});

function normalizarModelo(raw) {
  const m = (raw || "SEMICRITICA").toUpperCase().trim();
  if (m.includes("BANO") || m.includes("BAÑO")) return "BANOS";
  if (m.includes("NO CRITICA") || m.includes("NO CRÍTICA") || m.includes("NOCRITICA") || m.includes("NO_CRITICA")) return "NOCRITICA";
  if (m.includes("SEMI")) return "SEMICRITICA";
  if (m.includes("CRITICA") || m.includes("CRÍTICA")) return "CRITICA";
  return "SEMICRITICA";
}

function formatearFechaLatam(fechaISO) {
  if (!fechaISO) return "";
  const p = fechaISO.split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : fechaISO;
}

function nombreSupervisorLimpio(revRaw) {
  const txt = (revRaw || "").trim();
  if (!txt || txt.toUpperCase() === "PENDIENTE" || txt.toUpperCase() === "SUPERVISOR") return "";
  return txt.split("\n")[0].trim().toUpperCase();
}

function obtenerContratosSeleccionados() {
  const ids = Array.from(document.querySelectorAll(".chk-contrato-inf:checked")).map(cb => cb.value);
  return listaContratos.filter(c => ids.includes(String(c.id)));
}

function obtenerMapaContratos() {
  const mapa = {};
  listaContratos.forEach(c => { mapa[String(c.id)] = c; });
  return mapa;
}

function obtenerTituloContratos(contratosSel) {
  if (!contratosSel.length) return "SIN CONTRATO";
  if (contratosSel.length === 1) return contratosSel[0].nombre_cliente;
  return `CONSOLIDADO (${contratosSel.length} CONTRATOS): ${contratosSel.map(c => c.nombre_cliente).join(" / ")}`;
}

function obtenerCodigoArchivoContratos(contratosSel) {
  if (contratosSel.length === 1) return contratosSel[0].codigo_contrato;
  return `CONSOLIDADO_${contratosSel.length}_CONTRATOS`;
}

function actualizarTextoBotonContratos() {
  const btn = document.getElementById("btnDropdownContratos");
  const sel = obtenerContratosSeleccionados();
  if (!btn) return;
  if (sel.length === 0) btn.innerText = "Seleccione al menos un contrato...";
  else if (sel.length === 1) btn.innerText = `${sel[0].nombre_cliente} [${sel[0].codigo_contrato}]`;
  else btn.innerText = `✅ ${sel.length} contratos seleccionados`;
}

async function cargarContratos() {
  const cont = document.getElementById("infListaContratosCheck");
  const { data, error } = await supabase
    .from("trazabilidad_contratos")
    .select("*")
    .eq("activo", true)
    .order("nombre_cliente", { ascending: true });

  if (error) return alert("Error al cargar contratos: " + error.message);
  listaContratos = data || [];
  cont.innerHTML = "";

  listaContratos.forEach((c, idx) => {
    const idCheck = `chkCont_${c.id}`;
    const div = document.createElement("div");
    div.className = "form-check mb-1";
    div.innerHTML = `
      <input class="form-check-input chk-contrato-inf" type="checkbox" value="${c.id}" id="${idCheck}" ${idx === 0 ? "checked" : ""}>
      <label class="form-check-label small fw-semibold" for="${idCheck}" style="cursor:pointer;">
        ${c.nombre_cliente} <span class="text-muted">[${c.codigo_contrato}]</span>
      </label>
    `;
    div.querySelector("input").addEventListener("change", () => {
      actualizarTextoBotonContratos();
      cargarDatosMensuales();
    });
    cont.appendChild(div);
  });

  actualizarTextoBotonContratos();
  await cargarSupervisoresYContratos();
  if (listaContratos.length > 0) await cargarDatosMensuales();
}
async function cargarSupervisoresYContratos() {
  const sel = document.getElementById("infFiltroSupervisorGlobal");
  if (!sel) return;

  const [resUsu, resPuente] = await Promise.all([
    supabase.rpc("listar_usuarios_asistencia", { p_contrato_id: null }),
    supabase.from("trazabilidad_contrato_supervisores").select("contrato_id, supervisor_id")
  ]);

  const supervisores = (resUsu.data || []).filter(u => homologarRol(u.rol) === "SUPERVISOR");
  mapaContratosPorSupervisor = {};

  supervisores.forEach(s => {
    mapaContratosPorSupervisor[s.id] = new Set();
    if (s.contrato_base_id) mapaContratosPorSupervisor[s.id].add(String(s.contrato_base_id));
  });

  // Sumar contratos asignados en la tabla puente multi-contrato
  (resPuente.data || []).forEach(p => {
    if (!mapaContratosPorSupervisor[p.supervisor_id]) {
      mapaContratosPorSupervisor[p.supervisor_id] = new Set();
    }
    mapaContratosPorSupervisor[p.supervisor_id].add(String(p.contrato_id));
  });

  // Sumar si algún contrato lo tiene como supervisor_id directo
  listaContratos.forEach(c => {
    if (c.supervisor_id && mapaContratosPorSupervisor[c.supervisor_id]) {
      mapaContratosPorSupervisor[c.supervisor_id].add(String(c.id));
    }
  });

  sel.innerHTML = '<option value="">-- Todos / Selección Manual --</option>';
  supervisores.forEach(s => {
    const cant = mapaContratosPorSupervisor[s.id]?.size || 0;
    sel.appendChild(new Option(`${s.nombre_completo} (${cant} contratos)`, s.id));
  });
  listaSupervisoresGer = supervisores;
  const selSup2 = document.getElementById("supGerSupervisor");
  if (selSup2) {
    selSup2.innerHTML = '<option value="TODOS">-- Todos los Supervisores --</option>';
    supervisores.forEach(s => {
      const cant = mapaContratosPorSupervisor[s.id]?.size || 0;
      selSup2.appendChild(new Option(`${s.nombre_completo} (${cant} contratos)`, s.id));
    });
    poblarContratosSupGer();
  }
}

async function alCambiarSupervisorGlobal() {
  const supId = document.getElementById("infFiltroSupervisorGlobal").value;
  if (!supId) return; // Si vuelve a "Manual", deja los checks como el usuario los tenga

  const idsPermitidos = mapaContratosPorSupervisor[supId] || new Set();
  let marcados = 0;

  document.querySelectorAll(".chk-contrato-inf").forEach(cb => {
    const pertenece = idsPermitidos.has(String(cb.value));
    cb.checked = pertenece;
    if (pertenece) marcados++;
  });

  actualizarTextoBotonContratos();

  if (marcados === 0) {
    alert("⚠️ Este supervisor no tiene contratos activos vinculados todavía.");
    return;
  }

  await cargarDatosMensuales();
}
async function consultarTodoPaginado(construirQuery, tamanoLote = 1000) {
  let acumulado = [];
  let desde = 0;

  while (true) {
    const { data, error } = await construirQuery().range(desde, desde + tamanoLote - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;

    acumulado = acumulado.concat(data);
    if (data.length < tamanoLote) break;
    desde += tamanoLote;
  }

  return acumulado;
}

async function cargarDatosMensuales() {
  const contratosSel = obtenerContratosSeleccionados();
  const mesISO = document.getElementById("infSelMes").value;
  if (contratosSel.length === 0 || !mesISO) return;

  const ids = contratosSel.map(c => c.id);
  const [anio, mes] = mesISO.split("-").map(Number);
  const ultimoDia = new Date(anio, mes, 0).getDate();
  const fInicio = `${mesISO}-01`;
  const fFin = `${mesISO}-${String(ultimoDia).padStart(2, "0")}`;

  try {
    const [areasData, limpData, atpData] = await Promise.all([
      consultarTodoPaginado(() =>
        supabase
          .from("trazabilidad_areas")
          .select("*")
          .in("contrato_id", ids)
          .eq("activo", true)
          .order("piso", { ascending: true })
          .order("nombre_area", { ascending: true })
      ),
      consultarTodoPaginado(() =>
        supabase
          .from("trazabilidad_registros_limpieza")
          .select("*")
          .in("contrato_id", ids)
          .gte("fecha_registro", fInicio)
          .lte("fecha_registro", fFin)
          .order("fecha_registro", { ascending: true })
          .order("hora_registro", { ascending: true })
      ),
      consultarTodoPaginado(() =>
        supabase
          .from("trazabilidad_registros_atp")
          .select("*")
          .in("contrato_id", ids)
          .gte("fecha_registro", fInicio)
          .lte("fecha_registro", fFin)
          .order("fecha_registro", { ascending: false })
          .order("hora_registro", { ascending: false })
      )
    ]);

    areasContratoActual = areasData;
    registrosMesActual = limpData;
    registrosAtpMesActual = atpData;
  } catch (err) {
    alert("Error consultando datos: " + err.message);
    return;
  }

  calcularYMostrarKPIs();
  poblarFiltrosVistaArea();
  poblarFiltroSupervisores();
  renderizarRadarPrecaucion();
  renderizarControlHisopadosATP();
}

// =====================================================================
// 1.1 KPIS GERENCIALES Y VISTA POR ÁREA
// =====================================================================
function calcularYMostrarKPIs() {
  const total = registrosMesActual.length;
  let terminales = 0, concurrentes = 0, firmados = 0;
  const conteoPorArea = {}, conteoPorAux = {};
  const areasConRegistro = new Set(), areasConDT = new Set();

  registrosMesActual.forEach(r => {
    const tipo = (r.tipo_limpieza || "Concurrente").toUpperCase();
    const keyArea = `${r.contrato_id}||${r.piso}||${r.nombre_area}`;
    if (tipo.includes("TERMINAL")) { terminales++; areasConDT.add(keyArea); } else { concurrentes++; }
    if (nombreSupervisorLimpio(r.revisado_por_nombre)) firmados++;
    areasConRegistro.add(keyArea);
    conteoPorArea[r.nombre_area] = (conteoPorArea[r.nombre_area] || 0) + 1;
    const aux = (r.auxiliar_nombre || "SIN NOMBRE").trim().toUpperCase();
    conteoPorAux[aux] = (conteoPorAux[aux] || 0) + 1;
  });

  const totalAreas = areasContratoActual.length;
  document.getElementById("kpiTotalLimp").innerText = total;
  document.getElementById("kpiDesgloseTipo").innerText = `${concurrentes} Concurrentes | ${terminales} Terminales`;
  document.getElementById("kpiTerminalesTotal").innerText = terminales;
  document.getElementById("kpiAreasConDT").innerText = `${areasConDT.size} de ${totalAreas} áreas con DT`;
  document.getElementById("kpiAuditados").innerText = `${total > 0 ? Math.round((firmados / total) * 100) : 0}%`;
  document.getElementById("kpiFirmasDetalle").innerText = `${firmados} firmados | ${total - firmados} pendientes`;
  document.getElementById("kpiCobertura").innerText = `${totalAreas > 0 ? Math.round((areasConRegistro.size / totalAreas) * 100) : 0}%`;
  document.getElementById("kpiCoberturaDetalle").innerText = `${areasConRegistro.size} de ${totalAreas} áreas con registro`;

  const topAreas = Object.entries(conteoPorArea).sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (chartArea) chartArea.destroy();
  chartArea = new window.Chart(document.getElementById("chartLimpiezasArea"), {
    type: "bar",
    data: { labels: topAreas.map(x => x[0]), datasets: [{ label: "Limpiezas", data: topAreas.map(x => x[1]), backgroundColor: "#0284c7", borderRadius: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });

  const topAux = Object.entries(conteoPorAux).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (chartAux) chartAux.destroy();
  chartAux = new window.Chart(document.getElementById("chartAuxiliares"), {
    type: "bar",
    data: { labels: topAux.map(x => x[0]), datasets: [{ label: "Registros", data: topAux.map(x => x[1]), backgroundColor: "#10b981", borderRadius: 6 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
}

function poblarFiltrosVistaArea() {
  const selPiso = document.getElementById("infFiltroPiso");
  const pisos = [...new Set(areasContratoActual.map(a => a.piso))];
  selPiso.innerHTML = '<option value="">Todos los pisos...</option>';
  pisos.forEach(p => selPiso.appendChild(new Option(p, p)));
  poblarComboAreasVista();
}

function poblarComboAreasVista() {
  const pisoSel = document.getElementById("infFiltroPiso").value;
  const selArea = document.getElementById("infFiltroArea");
  const mapaC = obtenerMapaContratos();
  const multi = obtenerContratosSeleccionados().length > 1;
  const filtradas = pisoSel ? areasContratoActual.filter(a => a.piso === pisoSel) : areasContratoActual;

  selArea.innerHTML = '<option value="">Seleccione un área...</option>';
  filtradas.forEach(a => {
    const pref = multi ? `[${mapaC[String(a.contrato_id)]?.codigo_contrato || ""}] ` : "";
    selArea.appendChild(new Option(`${pref}${a.piso} — ${a.nombre_area}`, `${a.contrato_id}||${a.piso}||${a.nombre_area}`));
  });

  if (filtradas.length > 0) {
    selArea.value = `${filtradas[0].contrato_id}||${filtradas[0].piso}||${filtradas[0].nombre_area}`;
    renderizarTablaAreaIndividual();
  } else {
    document.getElementById("theadVistaArea").innerHTML = "";
    document.getElementById("tbodyVistaArea").innerHTML = '<tr><td class="text-center text-muted py-4">Sin áreas registradas.</td></tr>';
  }
}

function renderizarTablaAreaIndividual() {
  const val = document.getElementById("infFiltroArea").value;
  const thead = document.getElementById("theadVistaArea");
  const tbody = document.getElementById("tbodyVistaArea");
  if (!val) return;

  const [contratoId, piso, nombreArea] = val.split("||");
  const areaObj = areasContratoActual.find(a => String(a.contrato_id) === contratoId && a.piso === piso && a.nombre_area === nombreArea);
  const cols = COLUMNAS_MODELO[normalizarModelo(areaObj?.modelo_area)] || COLUMNAS_MODELO.SEMICRITICA;
  const regs = registrosMesActual.filter(r => String(r.contrato_id) === contratoId && r.piso === piso && r.nombre_area === nombreArea);
  const headers = ["FECHA", "HORA", "TIPO", ...cols.map(c => c.label), "AUXILIAR", "REVISADO POR", "OBSERVACIONES"];
  thead.innerHTML = `<tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr>`;

  if (regs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${headers.length}" class="text-center text-muted py-4">Sin registros en este mes para ${nombreArea}.</td></tr>`;
    return;
  }

  tbody.innerHTML = regs.map(r => {
    const chk = r.checklist || {};
    const tds = cols.map(c => {
      const ok = ["SI", "TRUE"].includes((chk[c.key] || "NO").toUpperCase());
      return `<td class="text-center">${ok ? '<span class="badge-si">✓</span>' : '<span class="badge-no">✗</span>'}</td>`;
    }).join("");
    return `<tr>
      <td class="text-center fw-bold">${formatearFechaLatam(r.fecha_registro)}</td>
      <td class="text-center">${(r.hora_registro || "").slice(0, 8)}</td>
      <td class="text-center fw-bold">${r.tipo_limpieza || "Concurrente"}</td>
      ${tds}
      <td class="text-center">${r.auxiliar_nombre || "-"}</td>
      <td class="text-center fw-bold">${nombreSupervisorLimpio(r.revisado_por_nombre) || '<span class="badge bg-light text-secondary border">PENDIENTE</span>'}</td>
      <td>${r.observaciones || "Sin novedades"}</td>
    </tr>`;
  }).join("");
}

// =====================================================================
// 1.2 RADAR DE PRECAUCIÓN Y SUPERVISIÓN QR
// =====================================================================
function poblarFiltroSupervisores() {
  const sel = document.getElementById("radarSelSupervisor");
  const sups = new Set();
  registrosMesActual.forEach(r => { const s = nombreSupervisorLimpio(r.revisado_por_nombre); if (s) sups.add(s); });
  sel.innerHTML = '<option value="TODOS">TODOS LOS SUPERVISORES / CONTROL</option>';
  [...sups].sort().forEach(s => sel.appendChild(new Option(s, s)));
}

function renderizarRadarPrecaucion() {
  const supFiltro = document.getElementById("radarSelSupervisor").value;
  const mesISO = document.getElementById("infSelMes").value;
  if (!mesISO) return;

  const [anio, mes] = mesISO.split("-").map(Number);
  const diasMes = new Date(anio, mes, 0).getDate();
  const hoyISO = new Date().toISOString().split("T")[0];
  const gridDias = document.getElementById("gridDiasPrecaucion");
  gridDias.innerHTML = "";

  for (let d = 1; d <= diasMes; d++) {
    const fISO = `${mesISO}-${String(d).padStart(2, "0")}`;
    const regsDia = registrosMesActual.filter(r => r.fecha_registro === fISO);
    const supDia = regsDia.filter(r => {
      const s = nombreSupervisorLimpio(r.revisado_por_nombre);
      return supFiltro === "TODOS" ? Boolean(s) : s === supFiltro;
    });
    const clase = fISO > hoyISO ? "dia-futuro" : (regsDia.length === 0 ? "dia-sin-limp" : (supDia.length === 0 ? "dia-sin-sup" : "dia-ok"));
    const div = document.createElement("div");
    div.className = `dia-pill ${clase}`;
    div.title = `${fISO}: ${regsDia.length} limpiezas, ${supDia.length} supervisiones`;
    div.innerHTML = `<div>${String(d).padStart(2, "0")}</div><div style="font-size:.62rem;">${regsDia.length}/${supDia.length}</div>`;
    gridDias.appendChild(div);
  }

  const tbody = document.getElementById("tbodyRadarAreas");
  tbody.innerHTML = "";
  let sinLimp = 0, sinDT = 0, sinSup = 0;
  const labelsSup = [], dataSup = [], resumenDT = [];

  areasContratoActual.forEach(a => {
    const regsArea = registrosMesActual.filter(r =>
      String(r.contrato_id) === String(a.contrato_id) &&
      r.piso === a.piso &&
      r.nombre_area === a.nombre_area
    );
    const dtArea = regsArea.filter(r => (r.tipo_limpieza || "").toUpperCase().includes("TERMINAL"));
    const firmasArea = regsArea.filter(r => {
      const s = nombreSupervisorLimpio(r.revisado_por_nombre);
      return supFiltro === "TODOS" ? Boolean(s) : s === supFiltro;
    });
    const ultimaFecha = regsArea.length > 0 ? formatearFechaLatam(regsArea[regsArea.length - 1].fecha_registro) : "Nunca en el mes";
    if (dtArea.length === 0) sinDT++;

    let badge = '<span class="badge bg-success">🟢 AL DÍA</span>';
    if (regsArea.length === 0) { sinLimp++; badge = '<span class="badge bg-danger">🔴 SIN LIMPIEZA</span>'; }
    else if (dtArea.length === 0) { badge = '<span class="badge bg-secondary">⚪ SIN DT</span>'; }
    else if (firmasArea.length === 0) { sinSup++; badge = '<span class="badge bg-warning text-dark">🟠 SIN SUPERVISIÓN</span>'; }

    labelsSup.push(a.nombre_area); dataSup.push(firmasArea.length);
    resumenDT.push({ area: a.nombre_area, dt: dtArea.length });

    tbody.insertAdjacentHTML("beforeend", `<tr>
      <td class="text-center fw-bold">${a.piso}</td>
      <td class="fw-semibold">${a.nombre_area}</td>
      <td class="text-center fw-bold ${regsArea.length === 0 ? "text-danger" : "text-primary"}">${regsArea.length}</td>
      <td class="text-center fw-bold ${dtArea.length === 0 ? "text-danger" : "text-success"}">${dtArea.length}</td>
      <td class="text-center fw-bold ${firmasArea.length === 0 ? "text-warning" : "text-success"}">${firmasArea.length}</td>
      <td class="text-center">${ultimaFecha}</td>
      <td class="text-center">${badge}</td>
    </tr>`);
  });

  document.getElementById("badgeAreasSinLimp").innerText = `${sinLimp} sin limpieza`;
  document.getElementById("badgeAreasSinDT").innerText = `${sinDT} sin DT`;
  document.getElementById("badgeAreasSinSup").innerText = `${sinSup} sin sup.`;

  if (chartSup) chartSup.destroy();
  chartSup = new window.Chart(document.getElementById("chartSupervisionArea"), {
    type: "bar",
    data: { labels: labelsSup.slice(0, 15), datasets: [{ label: "Firmas", data: dataSup.slice(0, 15), backgroundColor: "#4f46e5", borderRadius: 6 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
  });

  const topDT = resumenDT.sort((a, b) => b.dt - a.dt).slice(0, 15);
  if (chartTerm) chartTerm.destroy();
  chartTerm = new window.Chart(document.getElementById("chartTerminalesArea"), {
    type: "bar",
    data: { labels: topDT.map(x => x.area), datasets: [{ label: "DT", data: topDT.map(x => x.dt), backgroundColor: topDT.map(x => x.dt > 0 ? "#0d9488" : "#ef4444"), borderRadius: 6 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
}

// =====================================================================
// 1.3 CONTROL DE HISOPADOS ATP (LUMINOMETRÍA)
// =====================================================================
function renderizarControlHisopadosATP() {
  const total = registrosAtpMesActual.length;
  const aprobados = registrosAtpMesActual.filter(h => (h.estado || "").toUpperCase() === "APROBADO").length;
  const rechazados = registrosAtpMesActual.filter(h => (h.estado || "").toUpperCase() === "RECHAZADO").length;
  const sumaRlu = registrosAtpMesActual.reduce((acc, h) => acc + Number(h.rlu_medido || 0), 0);

  document.getElementById("kpiAtpTotal").innerText = total;
  document.getElementById("kpiAtpPctOk").innerText = `${total > 0 ? Math.round((aprobados / total) * 100) : 0}%`;
  document.getElementById("kpiAtpCantOk").innerText = `${aprobados} superficies seguras`;
  document.getElementById("kpiAtpPctRech").innerText = `${total > 0 ? Math.round((rechazados / total) * 100) : 0}%`;
  document.getElementById("kpiAtpCantRech").innerText = `${rechazados} desviaciones / re-limpieza`;
  document.getElementById("kpiAtpPromRlu").innerText = `${total > 0 ? Math.round(sumaRlu / total) : 0} RLU`;

  // Gráfico 1: Lectura RLU por Punto Crítico (Top 12)
  const muestraPuntos = registrosAtpMesActual.slice(0, 12);
  if (chartAtpPuntos) chartAtpPuntos.destroy();
  chartAtpPuntos = new window.Chart(document.getElementById("chartAtpPuntos"), {
    type: "bar",
    data: {
      labels: muestraPuntos.map(h => h.punto_muestreo || h.nombre_area),
      datasets: [{
        label: "RLU Medido",
        data: muestraPuntos.map(h => Number(h.rlu_medido || 0)),
        backgroundColor: muestraPuntos.map(h => (h.estado || "").toUpperCase() === "APROBADO" ? "#16a34a" : "#dc2626"),
        borderRadius: 6
      }]
    },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } }
  });

  // Gráfico 2: Aprobados vs Rechazados por Área
  const mapaAreaAtp = {};
  registrosAtpMesActual.forEach(h => {
    const k = h.nombre_area || "SIN ÁREA";
    if (!mapaAreaAtp[k]) mapaAreaAtp[k] = { ok: 0, fail: 0 };
    if ((h.estado || "").toUpperCase() === "APROBADO") mapaAreaAtp[k].ok++;
    else mapaAreaAtp[k].fail++;
  });
  const areasAtp = Object.entries(mapaAreaAtp).slice(0, 12);
  if (chartAtpAreas) chartAtpAreas.destroy();
  chartAtpAreas = new window.Chart(document.getElementById("chartAtpAreas"), {
    type: "bar",
    data: {
      labels: areasAtp.map(x => x[0]),
      datasets: [
        { label: "Aprobados", data: areasAtp.map(x => x[1].ok), backgroundColor: "#16a34a", borderRadius: 4 },
        { label: "Rechazados", data: areasAtp.map(x => x[1].fail), backgroundColor: "#dc2626", borderRadius: 4 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } }
  });

  renderizarTablaHisopadosAtp();
}

function renderizarTablaHisopadosAtp() {
  const filtroEst = document.getElementById("filtroEstadoAtp").value;
  const tbody = document.getElementById("tbodyHisopadosAtp");
  const lista = filtroEst === "TODOS"
    ? registrosAtpMesActual
    : registrosAtpMesActual.filter(h => (h.estado || "").toUpperCase() === filtroEst);

  if (lista.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="text-center text-muted py-4">No existen hisopados ATP para el filtro seleccionado.</td></tr>';
    return;
  }

  tbody.innerHTML = "";
  lista.forEach(h => {
    const est = (h.estado || "").toUpperCase();
    const badgeEst = est === "APROBADO"
      ? '<span class="badge bg-success">✓ APROBADO</span>'
      : '<span class="badge bg-danger">✗ RECHAZADO</span>';
    const fechaHora = `${formatearFechaLatam(h.fecha_registro)} ${(h.hora_registro || "").slice(0, 5)}`;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center fw-bold">${fechaHora}</td>
      <td class="text-center">${h.piso || "-"}</td>
      <td class="fw-semibold">${h.nombre_area || "-"}</td>
      <td>${h.punto_muestreo || "-"}</td>
      <td class="text-center fw-bold text-primary">${h.rlu_medido ?? 0}</td>
      <td class="text-center text-muted">${h.umbral_aplicado ?? 45}</td>
      <td class="text-center">${badgeEst}</td>
      <td class="text-center">${h.auditor_nombre || "-"}</td>
      <td class="text-center">${h.responsable_cliente || "-"}</td>
      <td>${h.observaciones_accion || "Sin novedades"}</td>
      <td class="text-center"></td>
    `;
    if (h.foto_url && h.foto_url.startsWith("http")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm btn-outline-primary py-0 px-2 fw-bold";
      btn.innerText = "📷 Ver";
      btn.onclick = () => {
        document.getElementById("modAtpImg").src = h.foto_url;
        document.getElementById("modAtpTitulo").innerText = `${h.nombre_area} — ${h.punto_muestreo}`;
        document.getElementById("modAtpSub").innerText = `${fechaHora} | ${h.rlu_medido ?? 0} RLU (${est})`;
        new window.bootstrap.Modal(document.getElementById("modalFotoAtpInf")).show();
      };
      tr.lastElementChild.appendChild(btn);
    } else {
      tr.lastElementChild.innerHTML = '<span class="text-muted small">—</span>';
    }
    tbody.appendChild(tr);
  });
}

function exportarExcelAtpMes() {
  const contratosSel = obtenerContratosSeleccionados();
  const mesISO = document.getElementById("infSelMes").value;
  if (contratosSel.length === 0 || registrosAtpMesActual.length === 0) return alert("No hay hisopados ATP para exportar.");
  const contrato = { nombre_cliente: obtenerTituloContratos(contratosSel), codigo_contrato: obtenerCodigoArchivoContratos(contratosSel) };

  const aoa = [
    ["CONTROL MICROBIOLÓGICO Y LUMINOMETRÍA ATP (CL-OP-0031)"],
    [`CONTRATO: ${contrato.nombre_cliente}`, `MES: ${mesISO}`],
    [],
    ["FECHA", "HORA", "PISO", "ÁREA", "PUNTO MUESTREADO", "RLU MEDIDO", "LÍMITE", "ESTADO", "AUDITOR", "RESPONSABLE CLIENTE", "OBSERVACIONES"]
  ];
  registrosAtpMesActual.forEach(h => aoa.push([
    formatearFechaLatam(h.fecha_registro), (h.hora_registro || "").slice(0, 8), h.piso || "", h.nombre_area || "",
    h.punto_muestreo || "", h.rlu_medido ?? 0, h.umbral_aplicado ?? 45, h.estado || "",
    h.auditor_nombre || "", h.responsable_cliente || "", h.observaciones_accion || "Sin novedades"
  ]));
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(aoa), "Hisopados_ATP");
  window.XLSX.writeFile(wb, `CL-OP-0031_ATP_${contrato.codigo_contrato}_${mesISO}.xlsx`);
}

// =====================================================================
// 1.4 INFORMES A EMITIR (FOTOS LOCALES EN RAM + PDF CL-OP-0045)
// =====================================================================
function manejarSeleccionFotosLocales(e) {
  const archivos = Array.from(e.target.files || []);
  if (!archivos.length) return;

  const disponibles = 8 - fotosLocalesInforme.length;
  if (disponibles <= 0) {
    alert("Ya alcanzaste el límite máximo de 8 fotografías locales.");
    e.target.value = "";
    return;
  }

  archivos.slice(0, disponibles).forEach(file => {
    const reader = new FileReader();
    reader.onload = ev => {
      fotosLocalesInforme.push({ dataUrl: ev.target.result, pie: file.name.replace(/\.[^/.]+$/, "") });
      renderizarPreviewFotosLocales();
    };
    reader.readAsDataURL(file);
  });
  e.target.value = "";
}

function renderizarPreviewFotosLocales() {
  const grid = document.getElementById("gridFotosLocalesPreview");
  document.getElementById("badgeConteoFotosLocales").innerText = `${fotosLocalesInforme.length} / 8 fotos`;

  if (fotosLocalesInforme.length === 0) {
    grid.innerHTML = '<div class="col-12 text-center text-muted small py-5 border rounded bg-light">Aún no has seleccionado fotografías locales. Puedes cargar hasta 8 fotos aquí.</div>';
    return;
  }

  grid.innerHTML = "";
  fotosLocalesInforme.forEach((f, idx) => {
    const col = document.createElement("div");
    col.className = "col-6 col-md-3";
    col.innerHTML = `
      <div class="foto-thumb-card">
        <button type="button" class="btn btn-danger btn-sm py-0 px-1 position-absolute top-0 end-0 m-1" data-idx="${idx}">✖</button>
        <img src="${f.dataUrl}" alt="Foto ${idx + 1}">
        <input type="text" class="form-control form-control-sm mt-1" style="font-size:.7rem;" value="${f.pie}" data-pie-idx="${idx}" placeholder="Descripción...">
      </div>
    `;
    col.querySelector("[data-idx]").onclick = () => { fotosLocalesInforme.splice(idx, 1); renderizarPreviewFotosLocales(); };
    col.querySelector("[data-pie-idx]").oninput = ev => { fotosLocalesInforme[idx].pie = ev.target.value; };
    grid.appendChild(col);
  });
}

function emitirInformeGerencialPDF() {
  const contratosSel = obtenerContratosSeleccionados();
  const mesISO = document.getElementById("infSelMes").value;
  if (contratosSel.length === 0) return alert("Seleccione al menos un contrato primero.");
  const contrato = {
    nombre_cliente: obtenerTituloContratos(contratosSel),
    codigo_contrato: contratosSel.map(c => c.codigo_contrato).join(", ")
  };

  const incLimp = document.getElementById("chkInfLimpiezas").checked;
  const incTerm = document.getElementById("chkInfTerminales").checked;
  const incAtp = document.getElementById("chkInfHisopados").checked;
  const incAsist = document.getElementById("chkInfAsistencia").checked;
  const incRuta = document.getElementById("chkInfRutaSup").checked;
  const obsExtra = (document.getElementById("txtObsGerencialInforme").value || "").trim();

  const totalLimp = registrosMesActual.length;
  const term = registrosMesActual.filter(r => (r.tipo_limpieza || "").toUpperCase().includes("TERMINAL")).length;
  const conc = totalLimp - term;
  const areasConDT = new Set(registrosMesActual.filter(r => (r.tipo_limpieza || "").toUpperCase().includes("TERMINAL")).map(r => `${r.contrato_id}||${r.piso}||${r.nombre_area}`)).size;
  const totalAtp = registrosAtpMesActual.length;
  const atpOk = registrosAtpMesActual.filter(h => (h.estado || "").toUpperCase() === "APROBADO").length;
  const atpFail = totalAtp - atpOk;
  const pctOk = totalAtp > 0 ? Math.round((atpOk / totalAtp) * 100) : 0;
  const fechaEmision = new Date().toLocaleDateString("es-EC");

  let numSec = 3;
  let bloquesDinamicos = "";

  // KPIs seleccionados
  const tarjetasKPI = [];
  if (incLimp) tarjetasKPI.push(`<div class="kpi-box border-blue"><div class="kt">LIMPIEZAS EJECUTADAS</div><div class="kv">${totalLimp}</div><div class="ks">${conc} Conc. | ${term} Term.</div></div>`);
  if (incTerm) tarjetasKPI.push(`<div class="kpi-box border-amber"><div class="kt">DESINFECCIONES TERMINALES (DT)</div><div class="kv">${term}</div><div class="ks">${areasConDT} de ${areasContratoActual.length} áreas con DT</div></div>`);
  if (incAtp) {
    const mapaC = obtenerMapaContratos();
    const filasAtp = totalAtp === 0
      ? `<tr><td colspan="8">No se registraron hisopados ATP en ${mesISO}.</td></tr>`
      : registrosAtpMesActual.map(h => {
          const nombreCont = mapaC[String(h.contrato_id)]?.nombre_cliente || "-";
          const respCli = h.responsable_cliente || "No especificado";
          return `<tr>
            <td>${formatearFechaLatam(h.fecha_registro)} ${(h.hora_registro || "").slice(0, 5)}</td>
            <td><strong>${nombreCont}</strong></td>
            <td>${h.piso || "-"}</td>
            <td>${h.nombre_area || "-"}</td>
            <td>${h.punto_muestreo || "-"}</td>
            <td><strong>${h.rlu_medido ?? 0}</strong></td>
            <td><strong>${h.estado || ""}</strong></td>
            <td><strong>${respCli}</strong></td>
          </tr>`;
        }).join("");

    const fotosAtpHTML = registrosAtpMesActual.filter(h => h.foto_url && h.foto_url.startsWith("http")).map(h => {
      const nombreCont = mapaC[String(h.contrato_id)]?.nombre_cliente || "";
      const respCli = h.responsable_cliente || "No especificado";
      return `
      <div class="foto-item">
        <img src="${h.foto_url}" alt="ATP">
        <div class="foto-pie">${nombreCont ? `${nombreCont} · ` : ""}${h.nombre_area} — ${h.punto_muestreo} (${h.rlu_medido ?? 0} RLU · ${h.estado})<br><span style="font-weight:600;color:#475569;">Responsable: ${respCli}</span></div>
      </div>`;
    }).join("");

    bloquesDinamicos += `
      <div class="sec">
        <h6>${numSec++}. METODOLOGÍA Y RESULTADOS DE LUMINOMETRÍA ATP (CL-OP-0031):</h6>
        <table class="tbl mb6"><thead><tr><th>Criterio</th><th>Áreas Críticas</th><th>Semicríticas / No Críticas</th><th>Interpretación</th></tr></thead>
          <tbody>
            <tr><td><strong>Limpieza Óptima</strong></td><td>0 - 15 RLU</td><td>0 - 45 RLU</td><td>Superficie libre de biocarga ATP.</td></tr>
            <tr><td><strong>Alerta / Revisar</strong></td><td>16 - 25 RLU</td><td>46 - 85 RLU</td><td>Posible fallo. Requiere re-limpieza.</td></tr>
            <tr><td><strong>Fallo Crítico</strong></td><td>&gt; 25 RLU</td><td>&gt; 85 RLU</td><td>Acción correctiva inmediata.</td></tr>
          </tbody>
        </table>
        <table class="tbl"><thead><tr><th>FECHA/HORA</th><th>CONTRATO / SEDE</th><th>PISO</th><th>ÁREA</th><th>PUNTO MUESTREADO</th><th>RLU</th><th>ESTADO</th><th>RESPONSABLE</th></tr></thead><tbody>${filasAtp}</tbody></table>
        ${fotosAtpHTML ? `<div class="mt6"><strong>Evidencia Fotográfica de Hisopados ATP:</strong><div class="fotos-grid">${fotosAtpHTML}</div></div>` : ""}
      </div>`;
  }

  if (incAsist) {
    bloquesDinamicos += `<div class="sec"><h6>${numSec++}. CONTROL DE ASISTENCIA Y CUMPLIMIENTO DE TURNOS:</h6><div class="box-gris">Módulo enlazado a Control de Asistencia y Nómina (datos consolidados de cobertura y puntualidad del periodo ${mesISO}).</div></div>`;
  }

  if (incRuta) {
    bloquesDinamicos += `<div class="sec"><h6>${numSec++}. CONTROL DE RUTA Y SUPERVISIÓN OPERATIVA:</h6><div class="box-gris">Módulo enlazado a Cronograma y Rondas de Supervisión (visitas ejecutadas y novedades de campo del periodo ${mesISO}).</div></div>`;
  }

  if (fotosLocalesInforme.length > 0) {
    const fotosLocHTML = fotosLocalesInforme.map((f, i) => `
      <div class="foto-item">
        <img src="${f.dataUrl}" alt="Evidencia ${i + 1}">
        <div class="foto-pie">${f.pie || `Evidencia Operativa #${i + 1}`}</div>
      </div>`).join("");
    bloquesDinamicos += `<div class="sec"><h6>${numSec++}. EVIDENCIA FOTOGRÁFICA DE GESTIÓN OPERATIVA:</h6><div class="fotos-grid">${fotosLocHTML}</div></div>`;
  }

const logoUrlAbsoluta = `${window.location.origin}/img/sello-cleanings.jpg`;
  const w = window.open("", "_blank");
  if (!w) {
    alert("⚠️ Tu navegador bloqueó la ventana del informe. Permite las ventanas emergentes (pop-ups) para emitir el PDF.");
    return;
  }

  w.document.write(`<!DOCTYPE html><html lang="es"><head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Informe CL-OP-0045 - ${contrato.nombre_cliente}</title>
    <style>
      @page { size: A4 portrait; margin: 14mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 10px; font-size: 10.5px; background: #e2e8f0; }
      .hoja-informe { width: 100%; max-width: 190mm; margin: 0 auto; background: #fff; padding: 12px; border-radius: 6px; box-shadow: 0 2px 10px rgba(0,0,0,.08); }
      .no-print { max-width: 190mm; margin: 0 auto 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
      .btn-imp { padding: 10px 18px; background: #0f172a; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; }
      .btn-cerrar { padding: 10px 14px; background: #64748b; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; }
      table.tbl { width: 100%; border-collapse: collapse; margin-top: 4px; table-layout: fixed; }
      table.tbl th, table.tbl td { border: 1px solid #334155; padding: 4px 4px; text-align: center; font-size: 9px; word-wrap: break-word; overflow-wrap: break-word; }
      table.tbl th { background: #0f172a; color: #fff; }
      table.tbl tr { page-break-inside: avoid; break-inside: avoid; }
      .sec { margin-bottom: 10px; }
      .sec h6 { margin: 0 0 4px; font-size: 10.5px; font-weight: 800; color: #0f172a; text-transform: uppercase; page-break-after: avoid; break-after: avoid; }
      .box-gris { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 9px; font-size: 9.8px; line-height: 1.4; word-wrap: break-word; }
      .kpi-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
      .kpi-box { border: 1px solid #cbd5e1; border-left: 4px solid #0284c7; border-radius: 6px; padding: 7px 10px; background: #fff; page-break-inside: avoid; break-inside: avoid; }
      .border-amber { border-left-color: #f59e0b; } .border-green { border-left-color: #16a34a; } .border-red { border-left-color: #dc2626; }
      .kt { font-size: 8.5px; font-weight: 800; color: #64748b; } .kv { font-size: 17px; font-weight: 900; } .ks { font-size: 8.5px; color: #475569; }
      .fotos-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 6px; }
      .foto-item { border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px; text-align: center; background: #fff; page-break-inside: avoid; break-inside: avoid; }
      .foto-item img { width: 100%; height: 215px; object-fit: contain; background: #f8fafc; border-radius: 4px; display: block; }
      .foto-pie { font-size: 8.5px; font-weight: 700; margin-top: 4px; color: #334155; word-wrap: break-word; }
      .mb6 { margin-bottom: 6px; } .mt6 { margin-top: 6px; }
      .firmas { width: 100%; border-collapse: collapse; margin-top: 16px; page-break-inside: avoid; break-inside: avoid; }
      .firmas th, .firmas td { border: 1.5px solid #0f172a; text-align: center; padding: 5px; width: 50%; }
      .firmas th { background: #e2e8f0; font-size: 9.5px; }
      @media screen and (max-width: 640px) {
        body { padding: 6px; }
        .hoja-informe { padding: 8px; }
        .fotos-grid { grid-template-columns: 1fr; }
        .foto-item img { height: auto; max-height: 320px; }
        .btn-imp, .btn-cerrar { width: 100%; }
      }
      @media print {
     body { background: #fff; padding: 0; margin: 0; }
     .no-print { display: none !important; }
     .hoja-informe { max-width: 100%; width: 100%; padding: 4mm 8mm; margin: 0; box-shadow: none; border-radius: 0; }
     .fotos-grid { grid-template-columns: repeat(2, 1fr) !important; }
     .foto-item img { height: 215px !important; }
   }
    </style></head><body>
    <div class="no-print">
      <button class="btn-imp" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
      <button class="btn-cerrar" onclick="window.close()">✖ Cerrar Vista</button>
    </div>

    <div class="hoja-informe">
      <table style="width:100%;border-collapse:collapse;border:1.5px solid #0f172a;margin-bottom:8px;table-layout:fixed;">
        <tr>
          <td style="width:22%;text-align:center;border:1px solid #0f172a;padding:5px;">
            <img src="${logoUrlAbsoluta}" style="max-width:100%;max-height:50px;object-fit:contain;">
          </td>
          <td style="width:54%;text-align:center;border:1px solid #0f172a;padding:5px;word-wrap:break-word;">
            <div style="font-size:12.5px;font-weight:900;">INFORME DE TRABAJO</div>
            <div style="font-size:9.5px;font-weight:800;color:#0284c7;">SISTEMA DE GESTIÓN DE CALIDAD-BIOSEGURIDAD Y CONTROL DE IAAS</div>
            <div style="font-size:8.5px;font-weight:700;color:#475569;">PROYECTO: "${contrato.nombre_cliente.toUpperCase()}"</div>
          </td>
          <td style="width:24%;border:1px solid #0f172a;padding:5px 6px;font-size:8.5px;line-height:1.45;">
            <div><strong>CÓDIGO:</strong> CL-OP-0045</div><div><strong>REVISIÓN:</strong> 01 | <strong>VERSIÓN:</strong> 00</div><div><strong>FECHA:</strong> ${fechaEmision}</div>
          </td>
        </tr>
      </table>

      <table class="tbl mb6">
        <tr><td style="width:22%;background:#f1f5f9;"><strong>CLIENTE / SEDE:</strong></td><td colspan="3" style="text-align:left;"><strong>${contrato.nombre_cliente.toUpperCase()} (${contrato.codigo_contrato})</strong></td></tr>
        <tr><td style="background:#f1f5f9;"><strong>PERIODO EVALUADO:</strong></td><td><strong>${mesISO}</strong></td><td style="background:#f1f5f9;"><strong>RESPONSABLE TÉCNICO:</strong></td><td>ING. HENRY AZOGUE P. (OPERACIONES, CALIDAD Y SST)</td></tr>
      </table>

      <div class="sec"><div class="box-gris"><strong>1. RESUMEN EJECUTIVO Y ALCANCE:</strong><br>Evaluación técnica y operativa de los servicios de saneamiento e higiene ejecutados por <strong>CLEANINGS ECUADOR</strong> en las instalaciones de <strong>${contrato.nombre_cliente.toUpperCase()}</strong> durante el periodo <strong>${mesISO}</strong>.</div></div>
      <div class="sec"><div class="box-gris"><strong>2. MARCO LEGAL:</strong> Bioseguridad para los establecimientos de salud pública del Ecuador (2016) y normativa técnica de evaluación ATP en superficies hospitalarias.</div></div>

      ${bloquesDinamicos}

      <div class="sec"><div class="box-gris"><strong>${numSec}. PLAN DE ACCIÓN Y MEJORA CONTINUA:</strong><br>
        • Capacitación operativa trimestral en técnicas mecánicas de arrastre y tiempos de contacto de desinfectantes.<br>
        • Monitoreo continuo con luminometría ATP y verificación de rutas de supervisión en campo.${obsExtra ? `<br>• <strong>Observación Gerencial:</strong> ${obsExtra}` : ""}
      </div></div>

      <div style="text-align:center;font-weight:800;color:#0284c7;margin:10px 0;">"Somos tu aliado de confianza en la limpieza hospitalaria"</div>

      <table class="firmas">
        <thead><tr><th>REALIZADO POR:</th><th>REVISADO POR:</th></tr></thead>
        <tbody>
          <tr><td style="height:52px;"></td><td style="height:52px;"></td></tr>
          <tr style="font-size:9px;">
            <td><strong>ING. HENRY AZOGUE P.</strong><br>Coordinador de Operaciones, Calidad y SST<br><strong>CLEANINGS ECUADOR</strong></td>
            <td><strong>ING. MARIA FERNANDA SANCHEZ</strong><br>Gerente Comercial<br><strong>CLEANINGS ECUADOR</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
  </body></html>`);
  w.document.close();
}

// =====================================================================
// EXPORTACIÓN MASIVA PDF (CL-OP-0030) Y EXCEL DE LIMPIEZAS
// =====================================================================
// =====================================================================
// EXPORTACIÓN MASIVA PDF (CL-OP-0030) Y EXCEL DE LIMPIEZAS
// =====================================================================
function exportarPDFConsolidadoMes() {
  const contratosSel = obtenerContratosSeleccionados();
  const mesISO = document.getElementById("infSelMes").value;
  if (contratosSel.length === 0 || areasContratoActual.length === 0) return alert("No hay áreas registradas para exportar.");

  const mapaC = obtenerMapaContratos();
  const contrato = {
    nombre_cliente: obtenerTituloContratos(contratosSel),
    codigo_contrato: obtenerCodigoArchivoContratos(contratosSel)
  };

  const ahora = new Date();
  const fechaImp = `${ahora.toLocaleDateString("es-EC")} ${ahora.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}`;
  let bloquesHTML = "";

  areasContratoActual.forEach(area => {
    const cols = COLUMNAS_MODELO[normalizarModelo(area.modelo_area)] || COLUMNAS_MODELO.SEMICRITICA;
    const regs = registrosMesActual.filter(r =>
      String(r.contrato_id) === String(area.contrato_id) &&
      r.piso === area.piso &&
      r.nombre_area === area.nombre_area
    );
    const nombreSede = (mapaC[String(area.contrato_id)]?.nombre_cliente || contrato.nombre_cliente).toUpperCase();
    const headers = ["FECHA", "HORA", "PISO", "ÁREA", "TIPO LIMPIEZA", ...cols.map(c => c.label), "AUXILIAR RESPONSABLE", "REVISADO POR", "OBSERVACIONES"];

    const filasHTML = regs.length === 0
      ? `<tr><td colspan="${headers.length}" style="padding:12px;color:#64748b;">Sin registros de limpieza en ${mesISO}.</td></tr>`
      : regs.map(r => {
          const chk = r.checklist || {};
          const tdsChk = cols.map(c => {
            const ok = ["SI", "TRUE"].includes((chk[c.key] || "NO").toUpperCase());
            return `<td><span class="${ok ? "badge-si" : "badge-no"}">${ok ? "✓" : "✗"}</span></td>`;
          }).join("");
          return `<tr><td>${formatearFechaLatam(r.fecha_registro)}</td><td>${(r.hora_registro || "").slice(0, 8)}</td><td>${r.piso || ""}</td><td>${r.nombre_area || ""}</td><td>${r.tipo_limpieza || "Concurrente"}</td>${tdsChk}<td>${r.auxiliar_nombre || ""}</td><td>${(r.revisado_por_nombre || "PENDIENTE").replace(/\n/g, "<br>")}</td><td>${r.observaciones || "Sin novedades"}</td></tr>`;
        }).join("");

    bloquesHTML += `<div class="pagina-area">
      <div class="print-header">
        <div class="print-top-bar"><div style="font-weight:900;font-size:15px;">CLEANINGS LIMPIEZA</div><h4>REGISTRO DE CONTROL DE LIMPIEZA Y DESINFECCIÓN</h4><div class="print-code">CÓDIGO: CL-OP-0030</div></div>
        <div class="print-contrato">PROYECTO: ${nombreSede}</div>
        <div class="print-meta-grid"><span><strong>PISO:</strong> ${area.piso}</span><span><strong>ÁREA:</strong> ${area.nombre_area}</span><span><strong>MES:</strong> ${mesISO}</span><span><strong>IMPRESIÓN:</strong> ${fechaImp}</span></div>
      </div>
      <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${filasHTML}</tbody></table>
      <div class="print-firmas">
        <div class="print-firma-box"><div class="print-firma-linea"></div><strong>COORDINACIÓN DE OPERACIONES Y SST</strong><span>CLEANINGS ECUADOR</span></div>
        <div class="print-firma-box"><div class="print-firma-linea"></div><strong>CONTROL DE CALIDAD</strong><span>${nombreSede}</span></div>
      </div>
    </div>`;
  });

  const v = window.open("", "_blank");
  v.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>CL-OP-0030 - ${contrato.nombre_cliente}</title>
    <style>
      @page { size: A4 landscape; margin: 5mm; }
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
      body { font-family: Arial, sans-serif; margin: 0; padding: 10px; background: #fff; color: #000; }
      .no-print { text-align: right; margin-bottom: 12px; }
      .pagina-area { page-break-after: always; break-after: page; margin-bottom: 24px; }
      .pagina-area:last-child { page-break-after: auto; break-after: auto; }
      .print-header { text-align: center; margin-bottom: 6px; border-bottom: 2px solid #0f172a; padding-bottom: 5px; }
      .print-top-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }
      .print-header h4 { margin: 0; font-size: 16px; font-weight: 900; }
      .print-code { font-size: 12px; font-weight: 900; border: 1.5px solid #0f172a; padding: 2px 8px; border-radius: 4px; }
      .print-contrato { font-size: 12px; font-weight: 800; color: #1e293b; margin: 2px 0 4px; }
      .print-meta-grid { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; }
      table { width: 100%; border-collapse: collapse; }
      th { background: #0f172a; color: #fff; border: 1px solid #0f172a; font-size: 7.5px; padding: 3px 2px; text-align: center; }
      td { border: 1px solid #475569; font-size: 8px; padding: 3px 2px; text-align: center; font-weight: 600; }
      .badge-si, .badge-no { display: inline-block; width: 14px; height: 14px; line-height: 14px; border-radius: 50%; font-size: 9px; font-weight: 900; }
      .badge-si { background: #dcfce7; color: #166534; } .badge-no { background: #fee2e2; color: #991b1b; }
      .print-firmas { margin-top: 32px; display: flex; justify-content: space-around; page-break-inside: avoid; padding: 0 40px; }
      .print-firma-box { width: 260px; text-align: center; }
      .print-firma-linea { border-top: 1.5px solid #0f172a; margin-bottom: 5px; }
      .print-firma-box strong { font-size: 10px; display: block; } .print-firma-box span { font-size: 9px; color: #475569; display: block; }
      @media print { .no-print { display: none; } body { padding: 0; } }
    </style></head><body>
    <div class="no-print"><button onclick="window.print()" style="padding:8px 18px;font-weight:bold;cursor:pointer;background:#0f172a;color:#fff;border:none;border-radius:6px;">🖨️ Imprimir / Guardar PDF (${areasContratoActual.length} Áreas)</button></div>
    ${bloquesHTML}
  </body></html>`);
  v.document.close();
}

function exportarExcelConsolidadoMes() {
  const contratosSel = obtenerContratosSeleccionados();
  const mesISO = document.getElementById("infSelMes").value;
  if (contratosSel.length === 0 || areasContratoActual.length === 0) return alert("No hay datos para exportar.");

  const mapaC = obtenerMapaContratos();
  const contrato = {
    nombre_cliente: obtenerTituloContratos(contratosSel),
    codigo_contrato: obtenerCodigoArchivoContratos(contratosSel)
  };

  const aoa = [
    ["REGISTRO CONSOLIDADO DE LIMPIEZA Y DESINFECCIÓN (CL-OP-0030)"],
    [`CONTRATO(S): ${contrato.nombre_cliente}`, `CÓDIGO: ${contrato.codigo_contrato}`, `MES: ${mesISO}`], []
  ];

  areasContratoActual.forEach(area => {
    const mod = normalizarModelo(area.modelo_area);
    const cols = COLUMNAS_MODELO[mod] || COLUMNAS_MODELO.SEMICRITICA;
    const regs = registrosMesActual.filter(r =>
      String(r.contrato_id) === String(area.contrato_id) &&
      r.piso === area.piso &&
      r.nombre_area === area.nombre_area
    );
    const nombreSede = mapaC[String(area.contrato_id)]?.nombre_cliente || "";

    aoa.push([`SEDE: ${nombreSede} | PISO: ${area.piso} | ÁREA: ${area.nombre_area} | MODELO: ${mod} | REGISTROS: ${regs.length}`]);
    aoa.push(["FECHA", "HORA", "PISO", "ÁREA", "TIPO LIMPIEZA", ...cols.map(c => c.label), "AUXILIAR RESPONSABLE", "REVISADO POR", "OBSERVACIONES"]);
    if (regs.length === 0) aoa.push(["Sin registros en el periodo seleccionado."]);
    else regs.forEach(r => {
      const chk = r.checklist || {};
      aoa.push([
        formatearFechaLatam(r.fecha_registro), (r.hora_registro || "").slice(0, 8), r.piso || "", r.nombre_area || "",
        r.tipo_limpieza || "Concurrente", ...cols.map(c => ["SI", "TRUE"].includes((chk[c.key] || "NO").toUpperCase()) ? "SI" : "NO"),
        r.auxiliar_nombre || "", (r.revisado_por_nombre || "PENDIENTE").replace(/\n/g, " "), r.observaciones || "Sin novedades"
      ]);
    });
    aoa.push([]);
  });

  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(aoa), "Consolidado_Limpieza");
  window.XLSX.writeFile(wb, `CL-OP-0030_${contrato.codigo_contrato}_${mesISO}.xlsx`);
}
// =====================================================================
// PESTAÑA 2: SUPERVISIÓN GERENCIAL (DIARIO / SEMANAL / MENSUAL + PDF)
// =====================================================================
function poblarContratosSupGer() {
  const supId = document.getElementById("supGerSupervisor")?.value || "TODOS";
  const selCont = document.getElementById("supGerContrato");
  if (!selCont) return;

  const idsPermitidos = supId === "TODOS" ? null : (mapaContratosPorSupervisor[supId] || new Set());
  const filtrados = idsPermitidos
    ? listaContratos.filter(c => idsPermitidos.has(String(c.id)))
    : listaContratos;

  selCont.innerHTML = `<option value="TODOS">-- Todos (${filtrados.length} contratos) --</option>`;
  filtrados.forEach(c => {
    selCont.appendChild(new Option(`${c.nombre_cliente} [${c.codigo_contrato}]`, c.id));
  });
}

function obtenerRangoSupGer() {
  const tipo = document.getElementById("supGerPeriodo")?.value || "SEMANAL";
  const fechaRef = document.getElementById("supGerFecha")?.value || new Date().toISOString().split("T")[0];
  const mesRef = document.getElementById("supGerMes")?.value || fechaRef.slice(0, 7);

  if (tipo === "DIARIO") return { tipo, inicio: fechaRef, fin: fechaRef, etiqueta: `DIARIO (${formatearFechaLatam(fechaRef)})` };
  if (tipo === "MENSUAL") {
    const [a, m] = mesRef.split("-").map(Number);
    const ult = new Date(a, m, 0).getDate();
    return { tipo, inicio: `${mesRef}-01`, fin: `${mesRef}-${String(ult).padStart(2, "0")}`, etiqueta: `MENSUAL (${mesRef})` };
  }
  const d = new Date(fechaRef + "T00:00:00");
  const diffLunes = d.getDay() === 0 ? -6 : 1 - d.getDay();
  const lunes = new Date(d);
  lunes.setDate(d.getDate() + diffLunes);
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  const ini = lunes.toISOString().split("T")[0];
  const fin = domingo.toISOString().split("T")[0];
  return { tipo, inicio: ini, fin, etiqueta: `SEMANAL (${formatearFechaLatam(ini)} al ${formatearFechaLatam(fin)})` };
}

function obtenerIdsContratosSupGer() {
  const supId = document.getElementById("supGerSupervisor")?.value || "TODOS";
  const contId = document.getElementById("supGerContrato")?.value || "TODOS";
  if (contId !== "TODOS") return [contId];
  if (supId !== "TODOS") return Array.from(mapaContratosPorSupervisor[supId] || []);
  return listaContratos.map(c => c.id);
}

async function cargarDatosSupervisionGerencial() {
  const ids = obtenerIdsContratosSupGer();
  const rango = obtenerRangoSupGer();
  const lbl = document.getElementById("lblRangoSupGer");
  if (lbl) lbl.innerText = rango.etiqueta;

  if (ids.length === 0) {
    supGerDT = []; supGerChk = []; supGerNov = []; supGerExt = [];
    renderizarTablasSupGer();
    return;
  }

  const [rDT, rChk, rNov, rExt] = await Promise.all([
    supabase.from("sup_cronograma_dt").select("*").in("contrato_id", ids)
      .gte("fecha_programada", rango.inicio).lte("fecha_programada", rango.fin).order("fecha_programada"),
    supabase.from("sup_checklist_auxiliares").select("*").in("contrato_id", ids)
      .gte("fecha", rango.inicio).lte("fecha", rango.fin).order("fecha", { ascending: false }),
    supabase.from("sup_novedades_seguimiento").select("*").in("contrato_id", ids)
      .gte("fecha_hallazgo", rango.inicio).lte("fecha_hallazgo", rango.fin).order("fecha_hallazgo", { ascending: false }),
    supabase.from("sup_trabajos_extras").select("*").in("contrato_id", ids)
      .gte("fecha_posible", rango.inicio).lte("fecha_posible", rango.fin).order("fecha_posible")
  ]);

  supGerDT = rDT.data || [];
  supGerChk = rChk.data || [];
  supGerNov = rNov.data || [];
  supGerExt = rExt.data || [];
  renderizarTablasSupGer();
}

function renderizarTablasSupGer() {
  const mapaC = obtenerMapaContratos();
  const nomC = id => mapaC[String(id)]?.nombre_cliente || "-";

  // 2.1 DT
  document.getElementById("gerKpiDtProg").innerText = `${supGerDT.filter(x => x.estado === "PROGRAMADA").length} Prog.`;
  document.getElementById("gerKpiDtEjec").innerText = `${supGerDT.filter(x => x.estado === "EJECUTADA").length} Ejec.`;
  document.getElementById("gerKpiDtReag").innerText = `${supGerDT.filter(x => x.estado === "REAGENDADA").length} Reag.`;
  document.getElementById("tbodyGerSupDT").innerHTML = supGerDT.length === 0
    ? '<tr><td colspan="6" class="text-center text-muted py-3">Sin registros DT en este periodo.</td></tr>'
    : supGerDT.map(r => `<tr>
        <td class="text-center fw-bold">${formatearFechaLatam(r.fecha_programada)}</td>
        <td class="fw-semibold">${nomC(r.contrato_id)}</td>
        <td><strong>${r.piso}</strong> — ${r.nombre_area}</td>
        <td class="text-center"><span class="badge ${r.estado === "EJECUTADA" ? "bg-success" : (r.estado === "REAGENDADA" ? "bg-warning text-dark" : "bg-primary")}">${r.estado}</span></td>
        <td>${r.estado === "REAGENDADA" ? `<strong class="text-danger">${r.motivo_reagendamiento || "-"}</strong> (Nueva: ${formatearFechaLatam(r.fecha_reagendada)})` : (r.observaciones || "-")}</td>
        <td class="text-center">${r.supervisor_nombre || "-"}</td>
      </tr>`).join("");

  // 2.2 Checklist
  const promChk = supGerChk.length > 0
    ? Math.round(supGerChk.reduce((a, b) => a + Number(b.porcentaje_cumplimiento || 0), 0) / supGerChk.length)
    : 0;
  document.getElementById("gerKpiChkProm").innerText = `Promedio: ${promChk}% (${supGerChk.length} eval.)`;
  document.getElementById("tbodyGerSupChk").innerHTML = supGerChk.length === 0
    ? '<tr><td colspan="6" class="text-center text-muted py-3">Sin evaluaciones en este periodo.</td></tr>'
    : supGerChk.map(r => `<tr>
        <td class="text-center fw-bold">${formatearFechaLatam(r.fecha)}</td>
        <td class="fw-semibold">${nomC(r.contrato_id)}</td>
        <td class="fw-bold">${r.auxiliar_nombre}</td>
        <td class="text-center"><span class="badge ${Number(r.porcentaje_cumplimiento) >= 85 ? "bg-success" : "bg-warning text-dark"}">${r.porcentaje_cumplimiento}%</span></td>
        <td>${r.observaciones || "Sin novedades"}</td>
        <td class="text-center">${r.supervisor_nombre || "-"}</td>
      </tr>`).join("");

  // 2.3 Novedades
  document.getElementById("gerKpiNovAb").innerText = `${supGerNov.filter(x => x.estado !== "CERRADA").length} Abiertas`;
  document.getElementById("gerKpiNovCe").innerText = `${supGerNov.filter(x => x.estado === "CERRADA").length} Cerradas`;
  document.getElementById("tbodyGerSupNov").innerHTML = supGerNov.length === 0
    ? '<tr><td colspan="7" class="text-center text-muted py-3">Sin novedades en este periodo.</td></tr>'
    : supGerNov.map(r => `<tr>
        <td class="text-center fw-bold">${formatearFechaLatam(r.fecha_hallazgo)}</td>
        <td class="fw-semibold">${nomC(r.contrato_id)}</td>
        <td>${r.area_ubicacion || "-"}</td>
        <td>${r.descripcion}${r.observacion_cierre ? `<div class="text-success small fw-bold">Cierre: ${r.observacion_cierre}</div>` : ""}</td>
        <td class="text-center">${formatearFechaLatam(r.fecha_estimada_cierre) || "-"}</td>
        <td class="text-center"><span class="badge ${r.estado === "CERRADA" ? "bg-success" : "bg-danger"}">${r.estado}</span></td>
        <td class="text-center">${r.foto_url ? `<a href="${r.foto_url}" target="_blank" class="btn btn-sm btn-outline-primary py-0 px-2">📷 Ver</a>` : "-"}</td>
      </tr>`).join("");

  // 2.4 Trabajos Extras
  document.getElementById("gerKpiExtPen").innerText = `${supGerExt.filter(x => x.estado !== "CONCLUIDO").length} Pendientes`;
  document.getElementById("gerKpiExtCon").innerText = `${supGerExt.filter(x => x.estado === "CONCLUIDO").length} Concluidos`;
  document.getElementById("tbodyGerSupExt").innerHTML = supGerExt.length === 0
    ? '<tr><td colspan="6" class="text-center text-muted py-3">Sin trabajos extras en este periodo.</td></tr>'
    : supGerExt.map(r => `<tr>
        <td class="text-center fw-bold">${formatearFechaLatam(r.fecha_posible)}</td>
        <td class="fw-semibold">${nomC(r.contrato_id)}</td>
        <td class="fw-bold">${r.actividad}</td>
        <td class="text-center">${r.responsable || "-"}</td>
        <td class="text-center"><span class="badge ${r.estado === "CONCLUIDO" ? "bg-success" : "bg-warning text-dark"}">${r.estado}</span></td>
        <td>${r.fecha_ejecucion ? `Ejecutado: ${formatearFechaLatam(r.fecha_ejecucion)}` : (r.observaciones || "-")}</td>
      </tr>`).join("");
}

function emitirPdfSupervisionGerencial(modulo) {
  const rango = obtenerRangoSupGer();
  const selSup = document.getElementById("supGerSupervisor");
  const selCont = document.getElementById("supGerContrato");
  const nomSup = selSup?.options[selSup.selectedIndex]?.text || "TODOS";
  const nomCont = selCont?.options[selCont.selectedIndex]?.text || "TODOS";
  const mapaC = obtenerMapaContratos();
  const nomC = id => mapaC[String(id)]?.nombre_cliente || "-";

  let contenido = "";
  if (modulo === "DT" || modulo === "CONSOLIDADO") {
    contenido += `<h4>1. CRONOGRAMA DE DESINFECCIONES TERMINALES Y REAGENDAMIENTOS (${supGerDT.length})</h4>
      <table><thead><tr><th>Fecha</th><th>Contrato</th><th>Piso / Área</th><th>Estado</th><th>Motivo / Detalle</th></tr></thead><tbody>
      ${supGerDT.map(r => `<tr><td>${formatearFechaLatam(r.fecha_programada)}</td><td>${nomC(r.contrato_id)}</td><td>${r.piso} — ${r.nombre_area}</td><td><strong>${r.estado}</strong></td><td>${r.estado === "REAGENDADA" ? `${r.motivo_reagendamiento || "-"} (Nueva: ${formatearFechaLatam(r.fecha_reagendada)})` : (r.observaciones || "-")}</td></tr>`).join("") || '<tr><td colspan="5">Sin registros</td></tr>'}
      </tbody></table>`;
  }
  if (modulo === "CHECKLIST" || modulo === "CONSOLIDADO") {
    contenido += `<h4>2. CONTROL DE SUPERVISIÓN POR AUXILIAR (${supGerChk.length})</h4>
      <table><thead><tr><th>Fecha</th><th>Contrato</th><th>Auxiliar</th><th>Cumplimiento</th><th>Observaciones</th></tr></thead><tbody>
      ${supGerChk.map(r => `<tr><td>${formatearFechaLatam(r.fecha)}</td><td>${nomC(r.contrato_id)}</td><td>${r.auxiliar_nombre}</td><td><strong>${r.porcentaje_cumplimiento}%</strong></td><td>${r.observaciones || "-"}</td></tr>`).join("") || '<tr><td colspan="5">Sin registros</td></tr>'}
      </tbody></table>`;
  }
  if (modulo === "NOVEDADES" || modulo === "CONSOLIDADO") {
    contenido += `<h4>3. NOVEDADES Y SEGUIMIENTO (${supGerNov.length})</h4>
      <table><thead><tr><th>Hallazgo</th><th>Contrato</th><th>Área</th><th>Descripción / Cierre</th><th>Estado</th></tr></thead><tbody>
      ${supGerNov.map(r => `<tr><td>${formatearFechaLatam(r.fecha_hallazgo)}</td><td>${nomC(r.contrato_id)}</td><td>${r.area_ubicacion || "-"}</td><td>${r.descripcion}${r.observacion_cierre ? ` | Cierre: ${r.observacion_cierre}` : ""}</td><td><strong>${r.estado}</strong></td></tr>`).join("") || '<tr><td colspan="5">Sin registros</td></tr>'}
      </tbody></table>`;
  }
  if (modulo === "EXTRAS" || modulo === "CONSOLIDADO") {
    contenido += `<h4>4. TRABAJOS EXTRAS (${supGerExt.length})</h4>
      <table><thead><tr><th>Fecha Posible</th><th>Contrato</th><th>Actividad</th><th>Responsable</th><th>Estado</th></tr></thead><tbody>
      ${supGerExt.map(r => `<tr><td>${formatearFechaLatam(r.fecha_posible)}</td><td>${nomC(r.contrato_id)}</td><td>${r.actividad}</td><td>${r.responsable || "-"}</td><td><strong>${r.estado}</strong></td></tr>`).join("") || '<tr><td colspan="5">Sin registros</td></tr>'}
      </tbody></table>`;
  }

  const w = window.open("", "_blank");
  if (!w) return alert("⚠️ Permite ventanas emergentes para emitir el PDF.");
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>Informe Supervisión ${modulo} - ${rango.etiqueta}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, sans-serif; color: #0f172a; font-size: 10.5px; margin: 0; padding: 10px; }
      .no-print { text-align: right; margin-bottom: 10px; }
      .box { border: 1px solid #cbd5e1; background: #f8fafc; padding: 8px 10px; border-radius: 6px; margin-bottom: 12px; }
      h3 { margin: 0 0 4px; color: #0284c7; } h4 { margin: 12px 0 4px; font-size: 11px; text-transform: uppercase; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
      th, td { border: 1px solid #334155; padding: 4px 6px; font-size: 9.5px; text-align: left; }
      th { background: #0f172a; color: #fff; text-align: center; }
      @media print { .no-print { display: none; } body { padding: 0; } }
    </style></head><body>
    <div class="no-print"><button onclick="window.print()" style="padding:8px 16px;background:#0f172a;color:#fff;border:none;border-radius:6px;font-weight:bold;cursor:pointer;">🖨️ Imprimir / Guardar PDF</button></div>
    <h3>INFORME DE SUPERVISIÓN OPERATIVA — CLEANINGS ECUADOR</h3>
    <div class="box">
      <strong>Supervisor:</strong> ${nomSup} &nbsp;|&nbsp; <strong>Contrato:</strong> ${nomCont}<br>
      <strong>Periodo:</strong> ${rango.etiqueta} &nbsp;|&nbsp; <strong>Fecha Emisión:</strong> ${new Date().toLocaleDateString("es-EC")}
    </div>
    ${contenido}
  </body></html>`);
  w.document.close();
}