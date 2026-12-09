// =====================================================================
// ARCHIVO: modulo-supervision/js/supervision.ctrl.js
// Controlador Operativo de Supervisión:
// 1) Servicios Eventuales (CRM -> Personal/QR -> Insumos -> Viáticos -> Gastos -> Cierre -> Informe PDF)
// 2) Contratos Fijos (Semáforo en Vivo, Coberturas y Novedades)
// =====================================================================
import {
  obtenerSesionActiva,
  obtenerContratosAutorizados,
  homologarRol,
  cerrarSesionTrazabilidad
} from "../../core/router.js";
import { supabase, subirFotoHisopadoStorage } from "../../core/supabaseClient.js";

let sesion = null;

// --- Estado Servicios Eventuales ---
let listaServiciosCRM = [];
let listaTodosUsuarios = [];
let listaCatalogoInv = [];
let listaPersonalSrv = [];
let listaInsumosSrv = [];
let viaticoActualSrv = null;
let listaGastosSrv = [];
let fotosInformeActual = []; // Array de URLs (máx 6)

let fotoGastoBase64 = "";
let fotoRecibiBase64 = "";

// --- Estado Contratos Fijos ---
let contratos = [];
let usuariosContrato = [];
let fotoEvidenciaBase64 = "";
let areasContratoFijo = [];
let fotoNovSegBase64 = "";

document.addEventListener("DOMContentLoaded", async () => {
 sesion = obtenerSesionActiva();
  const rolActual = sesion ? homologarRol(sesion.rol) : null;

  if (!sesion || (rolActual !== "CONTROL" && rolActual !== "SUPERVISOR")) {
    alert("⛔ Acceso restringido. Inicie sesión con sus credenciales administrativas.");
    window.location.href = "../../index.html";
    return;
  }

  const lbl = document.getElementById("lblUsuarioActivoSup");
  if (lbl) lbl.innerText = `👤 ${sesion.nombre} (${rolActual})`;

  // Si es SUPERVISOR: ocultar Nómina y cambiar "Menú Principal" por "Cerrar Sesión"
  if (rolActual === "SUPERVISOR") {
    document.querySelector('a[href*="asistencia.html"]')?.remove();
    const btnMenu = document.querySelector('a[href="../../index.html"]');
    if (btnMenu) {
      btnMenu.innerText = "Cerrar Sesión ✖";
      btnMenu.href = "#";
      btnMenu.addEventListener("click", async (e) => {
        e.preventDefault();
        await supabase.auth.signOut();
        cerrarSesionTrazabilidad();
      });
    }
  }

  const hoyISO = new Date().toISOString().split("T")[0];
  document.getElementById("supFecha").value = hoyISO;
  if (document.getElementById("supNovFechaInicio")) document.getElementById("supNovFechaInicio").value = hoyISO;
if (document.getElementById("supNovFechaFin")) document.getElementById("supNovFechaFin").value = hoyISO;

  document.getElementById("gasFecha").value = hoyISO;
 const inpFechaSrv = document.getElementById("txtFechaAsignacionSrv");
  if (inpFechaSrv) inpFechaSrv.value = hoyISO;
  // --- Eventos Servicios Eventuales ---
  document.getElementById("selServicioEventualSup").addEventListener("change", cargarDetallesServicioEventual);
  document.getElementById("btnRefrescarEventuales").addEventListener("click", cargarModuloEventuales);

  document.getElementById("formAsignarPersonalSrv").addEventListener("submit", agregarPersonalAlServicio);
  document.getElementById("selCatalogoInvSup").addEventListener("change", alElegirCatalogoInvSup);
  document.getElementById("formPedirInsumoEv").addEventListener("submit", agregarInsumoAlPedido);

  document.querySelectorAll(".inp-viatico").forEach(inp => {
    inp.addEventListener("input", recalcularTotalViaticos);
  });
  document.getElementById("formViaticosEv").addEventListener("submit", guardarBorradorViaticos);
  document.getElementById("btnPdfConsolidadoEv").addEventListener("click", imprimirPdfConsolidadoPedido);
  document.getElementById("btnCorreoConsolidadoEv").addEventListener("click", enviarCorreoConsolidadoPedido);
  document.getElementById("btnAprobarPedidoEv").addEventListener("click", aprobarPedidoCompleto);

  document.getElementById("gasFotoInput").addEventListener("change", e => comprimirImagenInput(e, b64 => (fotoGastoBase64 = b64)));
  document.getElementById("formGastoRealEv").addEventListener("submit", registrarGastoRealServicio);

  document.getElementById("cieFotoRecibi").addEventListener("change", e => comprimirImagenInput(e, b64 => (fotoRecibiBase64 = b64)));
  document.getElementById("formCierreCampoEv").addEventListener("submit", culminarServicioEnCampo);

  document.getElementById("infInputFotos").addEventListener("change", procesarFotosInformeFinal);
  document.getElementById("btnGuardarInformeEv").addEventListener("click", guardarInformeFinalServicio);
  document.getElementById("btnGenerarPdfInformeEv").addEventListener("click", generarPdfInformeFinal);

  // --- Eventos Contratos Fijos ---
  document.getElementById("supContrato").addEventListener("change", cargarPanelSupervision);
  document.getElementById("supFecha").addEventListener("change", cargarPanelSupervision);
  document.getElementById("btnRefrescarSupervision").addEventListener("click", cargarPanelSupervision);
  document.getElementById("formSupCrearServicio").addEventListener("submit", crearServicioYReasignarPersonal);
  document.getElementById("supNovFoto").addEventListener("change", e => comprimirImagenInput(e, b64 => (fotoEvidenciaBase64 = b64)));
  document.getElementById("formSupNovedad").addEventListener("submit", registrarPermisoOCambioSupervision);
const mesHoy = hoyISO.slice(0, 7);
  if (document.getElementById("supMes")) document.getElementById("supMes").value = mesHoy;
  if (document.getElementById("dtFechaProg")) document.getElementById("dtFechaProg").value = hoyISO;
  if (document.getElementById("chkFechaEval")) document.getElementById("chkFechaEval").value = hoyISO;
  if (document.getElementById("novSegFecha")) document.getElementById("novSegFecha").value = hoyISO;
  if (document.getElementById("extFechaPosible")) document.getElementById("extFechaPosible").value = hoyISO;

  document.getElementById("supPeriodoTipo")?.addEventListener("change", () => {
    const esMes = document.getElementById("supPeriodoTipo").value === "MENSUAL";
    document.getElementById("supFecha").style.display = esMes ? "none" : "block";
    document.getElementById("supMes").style.display = esMes ? "block" : "none";
    cargarPanelSupervision();
  });
  document.getElementById("supMes")?.addEventListener("change", cargarPanelSupervision);

  document.getElementById("formSupProgramarDT")?.addEventListener("submit", guardarProgramacionDT);
  document.getElementById("reagDtMotivo")?.addEventListener("change", (e) => {
    document.getElementById("boxReagDtOtro").style.display = e.target.value === "OTRO" ? "block" : "none";
  });
  document.getElementById("formModalReagendarDT")?.addEventListener("submit", guardarReagendamientoDT);

  document.getElementById("formSupChecklist")?.addEventListener("submit", guardarChecklistAuxiliar);
  document.getElementById("novSegFoto")?.addEventListener("change", e => comprimirImagenInput(e, b64 => (fotoNovSegBase64 = b64)));
  document.getElementById("formSupNovedadSeg")?.addEventListener("submit", guardarNovedadSeguimiento);
  document.getElementById("formSupTrabajoExtra")?.addEventListener("submit", guardarTrabajoExtra);

  // Carga inicial paralela
  await Promise.all([
    cargarModuloEventuales(),
    iniciarContratosSupervision()
  ]);

  iniciarSuscripcionEnVivo();
});

function mostrarAviso(msg) {
  const b = document.getElementById("msgFeedbackSup");
  b.innerText = msg;
  b.style.display = "block";
  setTimeout(() => (b.style.display = "none"), 4500);
}

function comprimirImagenInput(e, callback) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxW = 900;
      const escala = img.width > maxW ? maxW / img.width : 1;
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function obtenerUrlRaizERP() {
  return window.location.origin + window.location.pathname.replace(/\/modulo-supervision\/views\/supervision(\.html)?\/?$/i, "");
}
// =====================================================================
// MÓDULO 1: SERVICIOS EVENTUALES (CARGA MAESTRA Y CANDADOS)
// =====================================================================
async function cargarModuloEventuales(mantenerId = "") {
  const prevId = mantenerId || document.getElementById("selServicioEventualSup").value;

  const [resSrv, resUsu, resCat] = await Promise.all([
    supabase.from("crm_servicios").select("*").order("creado_en", { ascending: false }),
    supabase.rpc("listar_usuarios_asistencia", { p_contrato_id: null }),
    supabase.from("inventarios_catalogo").select("*").eq("activo", true).order("nombre_insumo", { ascending: true })
  ]);

  const rolActual = homologarRol(sesion.rol);
  listaServiciosCRM = (resSrv.data || []).filter(s =>
    rolActual === "CONTROL" || String(s.supervisor_id) === String(sesion.id)
  );

  listaTodosUsuarios = resUsu.data || [];
  listaCatalogoInv = resCat.data || [];

  // Poblar selector global de Servicios Eventuales
  const selSrv = document.getElementById("selServicioEventualSup");
  selSrv.innerHTML = "";
  if (listaServiciosCRM.length === 0) {
    selSrv.innerHTML = '<option value="">-- No hay servicios creados desde el CRM todavía --</option>';
  } else {
    listaServiciosCRM.forEach(s => {
      const supTxt = s.supervisor_nombre ? `Sup: ${s.supervisor_nombre}` : "SIN SUPERVISOR";
      selSrv.appendChild(new Option(`${s.codigo_servicio} — ${s.cliente_nombre} [${supTxt}]`, s.id));
    });
    if (prevId && listaServiciosCRM.some(x => x.id === prevId)) {
      selSrv.value = prevId;
    } else {
      selSrv.value = listaServiciosCRM[0].id;
    }
  }

  // Poblar selector de personal de Nómina (Subpestaña 2)
  const selPers = document.getElementById("selPersonalNominaSrv");
  const selCubre = document.getElementById("selPersonalCubreSrv");
  if (selCubre) {
    selCubre.innerHTML = '<option value="">-- Sin cobertura --</option>';
    listaTodosUsuarios.forEach(u => {
      selCubre.appendChild(new Option(`${u.nombre_completo} (${u.cargo_etiqueta || u.rol})`, u.id));
    });
  }

  selPers.innerHTML = '<option value="">-- Seleccione trabajador de Nómina --</option>';
  listaTodosUsuarios.forEach(u => {
    selPers.appendChild(new Option(`${u.nombre_completo} (${u.cargo_etiqueta || u.rol})`, u.id));
  });

  // Poblar selector de catálogo de Inventarios (Subpestaña 3)
  const selCat = document.getElementById("selCatalogoInvSup");
  selCat.innerHTML = '<option value="">-- Seleccione insumo, herramienta o maquinaria --</option>';
  listaCatalogoInv.forEach(c => {
    selCat.appendChild(new Option(`[${c.categoria}] ${c.nombre_insumo} — Stock: ${c.stock_actual} ${c.unidad}`, c.id));
  });

  renderizarTablaServiciosCRM();
  await cargarDetallesServicioEventual();
}

function obtenerServicioActivo() {
  const id = document.getElementById("selServicioEventualSup").value;
  return listaServiciosCRM.find(s => s.id === id) || null;
}

function badgeEstadoFlujo(estado) {
  const mapa = {
    CREADO_CRM: { cls: "bg-warning text-dark", txt: "🟡 CREADO EN CRM (Sin Supervisor)" },
    SUPERVISOR_ASIGNADO: { cls: "bg-info text-dark", txt: "🔵 SUPERVISOR ASIGNADO (En Pedido)" },
    PEDIDO_APROBADO: { cls: "bg-primary", txt: "📦 PEDIDO APROBADO (En Bodega / CRM)" },
    EN_PROCESO: { cls: "bg-success", txt: "🚀 EN PROCESO (Insumos Entregados)" },
    CULMINADO_CAMPO: { cls: "bg-dark", txt: "🏁 CULMINADO CAMPO (Falta Retorno Bodega)" },
    TERMINADO_FACTURAR: { cls: "bg-success border border-dark", txt: "✅ SERVICIO TERMINADO — FACTURAR" }
  };
  const info = mapa[estado] || mapa.CREADO_CRM;
  return `<span class="badge ${info.cls} badge-flujo">${info.txt}</span>`;
}

// =====================================================================
// SUBPESTAÑA 1: SERVICIOS DE LIMPIEZA Y ASIGNACIÓN DE SUPERVISOR
// =====================================================================
function renderizarTablaServiciosCRM() {
  const tbody = document.getElementById("tbodyServiciosCRM");
  tbody.innerHTML = "";

  if (listaServiciosCRM.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">Aún no hay servicios aprobados desde el CRM.</td></tr>';
    return;
  }

  const soloSupervisores = listaTodosUsuarios.filter(
    u => (u.rol || "").toUpperCase() === "SUPERVISOR"
  );

  const opcionesSup = soloSupervisores
    .map(u => `<option value="${u.id}">${u.nombre_completo}</option>`)
    .join("");

  listaServiciosCRM.forEach(s => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="fw-bold text-primary">${s.codigo_servicio}</td>
      <td><div class="fw-bold">${s.cliente_nombre}</div><small class="text-muted">${s.nombre_punto || ""}</small></td>
      <td>${s.ciudad || "Quito"}</td>
      <td class="text-center">${badgeEstadoFlujo(s.estado_flujo)}</td>
      <td>
        <select class="form-select form-select-sm fw-bold" id="selSup_${s.id}">
          <option value="">-- Designar Supervisor --</option>
          ${opcionesSup}
        </select>
      </td>
      <td class="text-center">
        <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-2" data-asignar-sup="${s.id}">
          💾 Asignar
        </button>
      </td>
    `;

    const sel = tr.querySelector(`#selSup_${s.id}`);
    if (s.supervisor_id) sel.value = s.supervisor_id;

    tr.querySelector(`[data-asignar-sup="${s.id}"]`).addEventListener("click", async () => {
      const supId = sel.value;
      if (!supId) {
        alert("Seleccione un supervisor de la lista de Nómina.");
        return;
      }
      const uSup = listaTodosUsuarios.find(u => u.id === supId);
      const nuevoEstado = (!s.estado_flujo || s.estado_flujo === "CREADO_CRM") ? "SUPERVISOR_ASIGNADO" : s.estado_flujo;

      const { error } = await supabase
        .from("crm_servicios")
        .update({
          supervisor_id: uSup.id,
          supervisor_nombre: uSup.nombre_completo,
          estado_flujo: nuevoEstado
        })
        .eq("id", s.id);

      if (error) {
        alert("Error al asignar supervisor: " + error.message);
        return;
      }

      mostrarAviso(`✅ Supervisor ${uSup.nombre_completo} asignado a ${s.codigo_servicio}. Subpestañas habilitadas.`);
      await cargarModuloEventuales(s.id);
    });

    tbody.appendChild(tr);
  });
}

// =====================================================================
// CARGA DE DETALLES DEL SERVICIO ACTIVO Y CONTROL DE CANDADOS
// =====================================================================
async function cargarDetallesServicioEventual() {
  const srv = obtenerServicioActivo();
  const subBotones = ["btnSubEv2", "btnSubEv3", "btnSubEv4", "btnSubEv5", "btnSubEv6", "btnSubEv7"];

  if (!srv || !srv.supervisor_id) {
    subBotones.forEach(id => document.getElementById(id).classList.add("disabled"));
    document.getElementById("lblInfoServicioActivoSup").innerHTML = srv
      ? `<span class="text-danger">⚠️ Asigne un supervisor en la Subpestaña 1 para desbloquear</span>`
      : "Seleccione un servicio";
    return;
  }

  // Desbloquear subpestañas 2 a 7
  subBotones.forEach(id => document.getElementById(id).classList.remove("disabled"));
  document.getElementById("lblInfoServicioActivoSup").innerHTML =
    `👷 ${srv.supervisor_nombre} &nbsp;|&nbsp; ${badgeEstadoFlujo(srv.estado_flujo)}`;

  const [resPers, resIns, resVia, resGas] = await Promise.all([
    supabase.from("crm_servicios_personal").select("*").eq("servicio_id", srv.id).order("usuario_nombre"),
    supabase.from("crm_servicios_bodega").select("*").eq("servicio_id", srv.id).order("fecha_movimiento"),
    supabase.from("crm_servicios_viaticos").select("*").eq("servicio_id", srv.id).maybeSingle(),
    supabase.from("crm_servicios_gastos").select("*").eq("servicio_id", srv.id).order("fecha_gasto", { ascending: false })
  ]);

  listaPersonalSrv = resPers.data || [];
  listaInsumosSrv = resIns.data || [];
  viaticoActualSrv = resVia.data || null;
  listaGastosSrv = resGas.data || [];

  renderizarSub2PersonalYQR(srv);
  renderizarSub3Insumos(srv);
  renderizarSub4Viaticos(srv);
  renderizarSub5Gastos();
  renderizarSub6Cierre(srv);
  renderizarSub7Informe(srv);
}

// =====================================================================
// SUBPESTAÑA 2: PERSONAL Y QR DE ASISTENCIA
// =====================================================================
function renderizarSub2PersonalYQR(srv) {
  const tbody = document.getElementById("tbodyPersonalAsignadoSrv");
  tbody.innerHTML = "";

  if (listaPersonalSrv.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted py-3">Sin personal asignado todavía.</td></tr>';
  } else {
    listaPersonalSrv.forEach((p, idx) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="text-center fw-bold text-muted">${idx + 1}</td>
        <td class="fw-bold">${p.usuario_nombre}</td>
        <td>${p.cargo || "AUXILIAR"}</td>
        <td class="text-center">
          <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-pers="${p.id}">🗑️</button>
        </td>
      `;
      tr.querySelector(`[data-del-pers="${p.id}"]`).addEventListener("click", async () => {
        await supabase.from("crm_servicios_personal").delete().eq("id", p.id);
        await cargarDetallesServicioEventual();
      });
      tbody.appendChild(tr);
    });
  }

  const urlQR = `${obtenerUrlRaizERP()}/asistencia-qr.html?servicio=${encodeURIComponent(srv.codigo_servicio)}`;
  const imgQR = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(urlQR)}`;
  document.getElementById("lblQrEvCodigo").innerText = `${srv.codigo_servicio} — ${srv.cliente_nombre}`;
  document.getElementById("imgQrEvServicio").src = imgQR;
  document.getElementById("linkAbrirQrEv").href = urlQR;
  document.getElementById("linkImprimirQrEv").href = imgQR;
}

async function agregarPersonalAlServicio(e) {
  e.preventDefault();
  const srv = obtenerServicioActivo();
  const userId = document.getElementById("selPersonalNominaSrv").value;
  const cubreId = document.getElementById("selPersonalCubreSrv")?.value || "";
  const fechaSrv = document.getElementById("txtFechaAsignacionSrv")?.value || new Date().toISOString().split("T")[0];

  if (!srv || !userId) return;

  const u = listaTodosUsuarios.find(x => x.id === userId);
  if (!u) return;

  if (cubreId && cubreId === userId) {
    alert("El auxiliar que cubre no puede ser la misma persona que sale al servicio.");
    return;
  }

  // 1. Registrar en el equipo del servicio (habilita su QR en asistencia-qr.html)
  const { error } = await supabase.from("crm_servicios_personal").upsert([{
    servicio_id: srv.id,
    usuario_id: u.id,
    usuario_nombre: u.nombre_completo,
    cargo: u.cargo_etiqueta || u.rol
  }], { onConflict: "servicio_id,usuario_id" });

  if (error) {
    alert("Error al asignar personal: " + error.message);
    return;
  }

  // 2. Actualizar calendario del auxiliar que sale al servicio (CELESTE, conservando su turno base real)
  const contratoBaseId = u.contrato_base_id || srv.contrato_origen_id || null;
  if (contratoBaseId) {
    const { data: turnoPrev } = await supabase
      .from("asistencia_turnos")
      .select("horas_turno_base, hora_entrada, hora_salida")
      .eq("usuario_id", u.id)
      .eq("fecha", fechaSrv)
      .maybeSingle();

    await supabase.from("asistencia_turnos").upsert([{
      contrato_id: contratoBaseId,
      usuario_id: u.id,
      fecha: fechaSrv,
      codigo_turno: "SRV",
      hora_entrada: turnoPrev?.hora_entrada || "07:00",
      hora_salida: turnoPrev?.hora_salida || "15:30",
      horas_turno_base: turnoPrev ? Number(turnoPrev.horas_turno_base ?? 0) : 0,
      estado_calendario: "EN_SERVICIO",
      observacion: `Servicio ${srv.codigo_servicio} (${srv.cliente_nombre})`
    }], { onConflict: "usuario_id,fecha" });

    // 3. Si hay compañero que cubre/dobla, marcarlo en VERDE y notificar a Nómina
    const uCubre = cubreId ? listaTodosUsuarios.find(x => x.id === cubreId) : null;
    if (uCubre) {
      const { data: turnoCubrePrev } = await supabase
        .from("asistencia_turnos")
        .select("horas_turno_base, hora_entrada, hora_salida")
        .eq("usuario_id", uCubre.id)
        .eq("fecha", fechaSrv)
        .maybeSingle();

      await supabase.from("asistencia_turnos").upsert([{
        contrato_id: contratoBaseId,
        usuario_id: uCubre.id,
        fecha: fechaSrv,
        codigo_turno: "CUBRE",
        hora_entrada: turnoCubrePrev?.hora_entrada || turnoPrev?.hora_entrada || "07:00",
        hora_salida: turnoPrev?.hora_salida || turnoCubrePrev?.hora_salida || "19:00",
        horas_turno_base: turnoCubrePrev?.horas_turno_base ?? turnoPrev?.horas_turno_base ?? 8,
        estado_calendario: "CUBRIENDO_TURNO",
        reemplaza_a_usuario_id: u.id,
        observacion: `Cubre a ${u.nombre_completo} (en ${srv.codigo_servicio})`
      }], { onConflict: "usuario_id,fecha" });

      await supabase.from("asistencia_novedades").insert([{
        contrato_id: contratoBaseId,
        fecha_novedad: fechaSrv,
        tipo_novedad: "SALIDA_A_SERVICIO",
        usuario_titular_id: u.id,
        usuario_reemplazo_id: uCubre.id,
        descripcion: `Servicio ${srv.codigo_servicio} (${srv.cliente_nombre}): Sale ${u.nombre_completo}, cubre/dobla ${uCubre.nombre_completo}`,
        registrado_por: sesion ? sesion.nombre : (srv.supervisor_nombre || "SUPERVISIÓN")
      }]);
    }
  }

  if (document.getElementById("selPersonalCubreSrv")) {
    document.getElementById("selPersonalCubreSrv").value = "";
  }

  mostrarAviso(`👥 ${u.nombre_completo} asignado a ${srv.codigo_servicio} y calendario (${fechaSrv}) actualizado.`);
  await cargarDetallesServicioEventual();
}
// =====================================================================
// SUBPESTAÑA 3: INSUMOS, HERRAMIENTAS Y MAQUINARIA
// =====================================================================
function alElegirCatalogoInvSup() {
  const catId = document.getElementById("selCatalogoInvSup").value;
  const item = listaCatalogoInv.find(c => c.id === catId);
  document.getElementById("txtCatInsumoSup").value = item ? item.categoria : "";
}

async function agregarInsumoAlPedido(e) {
  e.preventDefault();
  const srv = obtenerServicioActivo();
  const catId = document.getElementById("selCatalogoInvSup").value;
  const cant = parseFloat(document.getElementById("txtCantInsumoSup").value) || 0;
  if (!srv || !catId || cant <= 0) return;

  const item = listaCatalogoInv.find(c => c.id === catId);
  if (!item) return;

  const { error } = await supabase.from("crm_servicios_bodega").insert([{
    servicio_id: srv.id,
    codigo_servicio: srv.codigo_servicio,
    insumo_catalogo_id: item.id,
    insumo_nombre: item.nombre_insumo,
    categoria: item.categoria || "IMPLEMENTOS",
    unidad: item.unidad || "UND",
    cantidad_solicitada: cant,
    cantidad_entregada: 0,
    cantidad_devuelta: 0,
    costo_unitario: parseFloat(item.costo_unitario) || 0,
    estado_despacho: "SOLICITADO",
    responsable_retiro: srv.supervisor_nombre || ""
  }]);

  if (error) {
    alert("Error al añadir al pedido: " + error.message);
    return;
  }

  document.getElementById("txtCantInsumoSup").value = "1";
  mostrarAviso(`📦 Añadido al pedido: ${cant} ${item.unidad} de ${item.nombre_insumo}.`);
  await cargarDetallesServicioEventual();
}

function renderizarSub3Insumos(srv) {
  const tbody = document.getElementById("tbodyInsumosPedidosEv");
  tbody.innerHTML = "";

  if (listaInsumosSrv.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">Aún no ha solicitado insumos ni maquinaria para este servicio.</td></tr>';
    return;
  }

  listaInsumosSrv.forEach((m, idx) => {
    const esMaq = (m.categoria || "").toUpperCase() === "MAQUINARIA";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center fw-bold text-muted">${idx + 1}</td>
      <td class="text-center"><span class="badge ${esMaq ? "bg-warning text-dark" : "bg-secondary"}">${m.categoria || "INSUMO"}</span></td>
      <td class="fw-bold">${m.insumo_nombre}</td>
      <td class="text-center">${m.unidad || "UND"}</td>
      <td class="text-center fw-bold text-primary">${m.cantidad_solicitada || m.cantidad_entregada}</td>
      <td class="text-center"><span class="badge bg-info text-dark">${m.estado_despacho || "SOLICITADO"}</span></td>
      <td class="text-center">
        ${m.estado_despacho === "ENTREGADO"
          ? '<span class="text-muted small">Entregado</span>'
          : `<button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-ins="${m.id}">🗑️</button>`}
      </td>
    `;
    tr.querySelector(`[data-del-ins="${m.id}"]`)?.addEventListener("click", async () => {
      await supabase.from("crm_servicios_bodega").delete().eq("id", m.id);
      await cargarDetallesServicioEventual();
    });
    tbody.appendChild(tr);
  });
}

// =====================================================================
// SUBPESTAÑA 4: VIÁTICOS, PDF CONSOLIDADO, CORREO Y APROBACIÓN
// =====================================================================
function recalcularTotalViaticos() {
  const alim = parseFloat(document.getElementById("viaAlimentacion").value) || 0;
  const comb = parseFloat(document.getElementById("viaCombustible").value) || 0;
  const bebi = parseFloat(document.getElementById("viaBebidas").value) || 0;
  const logi = parseFloat(document.getElementById("viaLogistica").value) || 0;
  const vari = parseFloat(document.getElementById("viaVarios").value) || 0;
  document.getElementById("viaTotal").value = (alim + comb + bebi + logi + vari).toFixed(2);
}

function renderizarSub4Viaticos(srv) {
  const v = viaticoActualSrv;
  document.getElementById("viaAlimentacion").value = v ? Number(v.alimentacion || 0).toFixed(2) : "0.00";
  document.getElementById("viaCombustible").value = v ? Number(v.combustible || 0).toFixed(2) : "0.00";
  document.getElementById("viaBebidas").value = v ? Number(v.bebidas || 0).toFixed(2) : "0.00";
  document.getElementById("viaLogistica").value = v ? Number(v.logistica || 0).toFixed(2) : "0.00";
  document.getElementById("viaVarios").value = v ? Number(v.gastos_varios || 0).toFixed(2) : "0.00";
  document.getElementById("viaDetalleVarios").value = v ? (v.detalle_gastos_varios || "") : "";
  recalcularTotalViaticos();

  const badge = document.getElementById("badgeEstadoPedidoEv");
  if (srv.pedido_aprobado) {
    badge.className = "badge bg-success";
    badge.innerText = `✅ APROBADO (${srv.pedido_aprobado_por || "SUPERVISIÓN"})`;
  } else {
    badge.className = "badge bg-warning text-dark";
    badge.innerText = "📝 BORRADOR (Pendiente de Aprobar)";
  }
}

async function guardarViaticosBD(estadoViatico = "BORRADOR") {
  const srv = obtenerServicioActivo();
  if (!srv) return false;

  const payload = {
    servicio_id: srv.id,
    codigo_servicio: srv.codigo_servicio,
    alimentacion: parseFloat(document.getElementById("viaAlimentacion").value) || 0,
    combustible: parseFloat(document.getElementById("viaCombustible").value) || 0,
    bebidas: parseFloat(document.getElementById("viaBebidas").value) || 0,
    logistica: parseFloat(document.getElementById("viaLogistica").value) || 0,
    gastos_varios: parseFloat(document.getElementById("viaVarios").value) || 0,
    detalle_gastos_varios: document.getElementById("viaDetalleVarios").value.trim(),
    total_solicitado: parseFloat(document.getElementById("viaTotal").value) || 0,
    estado_viatico: estadoViatico,
    solicitado_por: sesion ? sesion.nombre : srv.supervisor_nombre,
    aprobado_por: estadoViatico === "SOLICITADO_CRM" ? (sesion ? sesion.nombre : srv.supervisor_nombre) : null
  };

  const res = viaticoActualSrv
    ? await supabase.from("crm_servicios_viaticos").update(payload).eq("id", viaticoActualSrv.id)
    : await supabase.from("crm_servicios_viaticos").insert([payload]);

  if (res.error) {
    alert("Error al guardar viáticos: " + res.error.message);
    return false;
  }
  return true;
}

async function guardarBorradorViaticos(e) {
  e.preventDefault();
  const ok = await guardarViaticosBD(viaticoActualSrv?.estado_viatico || "BORRADOR");
  if (ok) {
    mostrarAviso("💾 Borrador de viáticos guardado correctamente.");
    await cargarDetallesServicioEventual();
  }
}

async function aprobarPedidoCompleto() {
  const srv = obtenerServicioActivo();
  if (!srv) return;

  if (!confirm(`¿Aprobar el pedido de ${srv.codigo_servicio}?\nEsto enviará los insumos/maquinaria a INVENTARIOS y la solicitud de viáticos al CRM.`)) return;

  const okVia = await guardarViaticosBD("SOLICITADO_CRM");
  if (!okVia) return;

  const nuevoFlujo = (srv.estado_flujo === "CREADO_CRM" || srv.estado_flujo === "SUPERVISOR_ASIGNADO")
    ? "PEDIDO_APROBADO"
    : srv.estado_flujo;

  const { error } = await supabase
    .from("crm_servicios")
    .update({
      pedido_aprobado: true,
      pedido_aprobado_por: sesion ? sesion.nombre : srv.supervisor_nombre,
      fecha_aprobacion_pedido: new Date().toISOString(),
      estado_flujo: nuevoFlujo
    })
    .eq("id", srv.id);

  if (error) {
    alert("Error al aprobar pedido: " + error.message);
    return;
  }

  mostrarAviso("✅ Pedido APROBADO. Insumos liberados a Bodega (Inventarios) y Viáticos enviados al CRM.");
  await cargarModuloEventuales(srv.id);
}

function imprimirPdfConsolidadoPedido() {
  const srv = obtenerServicioActivo();
  if (!srv) return;

  const filasIns = listaInsumosSrv.map((m, i) => `
    <tr>
      <td style="text-align:center;">${i + 1}</td>
      <td>${m.categoria || "INSUMO"}</td>
      <td><strong>${m.insumo_nombre}</strong></td>
      <td style="text-align:center;">${m.unidad || "UND"}</td>
      <td style="text-align:center; font-weight:bold;">${m.cantidad_solicitada || m.cantidad_entregada}</td>
    </tr>
  `).join("") || '<tr><td colspan="5" style="text-align:center;">Sin insumos solicitados</td></tr>';

  const v = {
    alim: parseFloat(document.getElementById("viaAlimentacion").value) || 0,
    comb: parseFloat(document.getElementById("viaCombustible").value) || 0,
    bebi: parseFloat(document.getElementById("viaBebidas").value) || 0,
    logi: parseFloat(document.getElementById("viaLogistica").value) || 0,
    vari: parseFloat(document.getElementById("viaVarios").value) || 0,
    det: document.getElementById("viaDetalleVarios").value || "-",
    tot: parseFloat(document.getElementById("viaTotal").value) || 0
  };

  const win = window.open("", "_blank");
  win.document.write(`
    <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>Pedido Consolidado ${srv.codigo_servicio}</title>
    <style>
      body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;font-size:12px}
      h2{margin:0 0 4px 0} .box{border:1px solid #cbd5e1;padding:12px;border-radius:6px;margin-bottom:14px;background:#f8fafc}
      table{width:100%;border-collapse:collapse;margin-bottom:14px}
      th,td{border:1px solid #94a3b8;padding:6px 8px} th{background:#0f172a;color:#fff;font-size:11px}
    </style></head><body>
      <h2>SOLICITUD OPERATIVA DE INSUMOS Y VIÁTICOS — ${srv.codigo_servicio}</h2>
      <div class="box">
        <strong>Cliente:</strong> ${srv.cliente_nombre} | <strong>Punto:</strong> ${srv.nombre_punto} (${srv.ciudad})<br>
        <strong>Supervisor Asignado:</strong> ${srv.supervisor_nombre} | <strong>Fecha:</strong> ${new Date().toLocaleDateString("es-EC")}
      </div>
      <h4>1. INSUMOS, HERRAMIENTAS Y MAQUINARIA REQUERIDOS (BODEGA)</h4>
      <table><thead><tr><th>#</th><th>Categoría</th><th>Descripción</th><th>Und</th><th>Cant.</th></tr></thead><tbody>${filasIns}</tbody></table>
      <h4>2. DESGLOSE DE VIÁTICOS SOLICITADOS (FINANZAS / CRM)</h4>
      <table>
        <thead><tr><th>Alimentación</th><th>Combustible</th><th>Bebidas</th><th>Logística</th><th>Gastos Varios</th><th>TOTAL ($)</th></tr></thead>
        <tbody><tr style="text-align:center;font-weight:bold;">
          <td>$${v.alim.toFixed(2)}</td><td>$${v.comb.toFixed(2)}</td><td>$${v.bebi.toFixed(2)}</td>
          <td>$${v.logi.toFixed(2)}</td><td>$${v.vari.toFixed(2)}</td><td style="color:#15803d;font-size:14px;">$${v.tot.toFixed(2)}</td>
        </tr></tbody>
      </table>
      <div class="box"><strong>Detalle Gastos Varios:</strong> ${v.det}</div>
      <script>window.print();<\/script>
    </body></html>
  `);
  win.document.close();
}

function enviarCorreoConsolidadoPedido() {
  const srv = obtenerServicioActivo();
  if (!srv) return;

  const listaTxt = listaInsumosSrv.map((m, i) => `  ${i + 1}. [${m.categoria}] ${m.insumo_nombre} — ${m.cantidad_solicitada} ${m.unidad}`).join("\n") || "  (Sin insumos)";
  const tot = document.getElementById("viaTotal").value;

  const subject = encodeURIComponent(`Pedido Insumos y Viáticos - ${srv.codigo_servicio} (${srv.cliente_nombre})`);
  const body = encodeURIComponent(
    `Estimados,\n\nSe remite la solicitud operativa para el servicio ${srv.codigo_servicio} — ${srv.cliente_nombre} (${srv.nombre_punto}).\n` +
    `Supervisor asignado: ${srv.supervisor_nombre}\n\n` +
    `INSUMOS Y MAQUINARIA:\n${listaTxt}\n\n` +
    `VIÁTICOS SOLICITADOS: $${tot}\n` +
    `- Alimentación: $${document.getElementById("viaAlimentacion").value}\n` +
    `- Combustible: $${document.getElementById("viaCombustible").value}\n` +
    `- Bebidas: $${document.getElementById("viaBebidas").value}\n` +
    `- Logística: $${document.getElementById("viaLogistica").value}\n` +
    `- Gastos Varios: $${document.getElementById("viaVarios").value} (${document.getElementById("viaDetalleVarios").value || "-"})\n\n` +
    `Saludos,\nOperaciones`
  );
  window.open(`mailto:?subject=${subject}&body=${body}`, "_blank");
}

// =====================================================================
// SUBPESTAÑA 5: REGISTRO DE GASTOS REALES Y FOTOS DE FACTURAS
// =====================================================================
async function registrarGastoRealServicio(e) {
  e.preventDefault();
  const srv = obtenerServicioActivo();
  if (!srv) return;

  const btn = document.getElementById("btnGuardarGastoEv");
  btn.disabled = true;
  btn.innerText = "Subiendo...";

  try {
    let urlFoto = "";
    if (fotoGastoBase64) {
      urlFoto = await subirFotoHisopadoStorage(fotoGastoBase64, `GASTOS_${srv.codigo_servicio}`, "FACTURA");
    }

    const { error } = await supabase.from("crm_servicios_gastos").insert([{
      servicio_id: srv.id,
      codigo_servicio: srv.codigo_servicio,
      fecha_gasto: document.getElementById("gasFecha").value,
      categoria: document.getElementById("gasCategoria").value,
      numero_factura: document.getElementById("gasFactura").value.trim(),
      descripcion: document.getElementById("gasDetalle").value.trim(),
      monto: parseFloat(document.getElementById("gasMonto").value) || 0,
      responsable: sesion ? sesion.nombre : srv.supervisor_nombre,
      foto_factura_url: urlFoto
    }]);

    if (error) throw error;

    fotoGastoBase64 = "";
    document.getElementById("gasFactura").value = "";
    document.getElementById("gasMonto").value = "";
    document.getElementById("gasDetalle").value = "";
    document.getElementById("gasFotoInput").value = "";
    mostrarAviso("🧾 Gasto real registrado y enviado al Control 360° del CRM.");
    await cargarDetallesServicioEventual();
  } catch (err) {
    alert("Error al registrar gasto: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "💾 Registrar Gasto y Subir Foto";
  }
}

function renderizarSub5Gastos() {
  const tbody = document.getElementById("tbodyGastosEv");
  tbody.innerHTML = "";

  if (listaGastosSrv.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">Sin gastos reales registrados en este servicio.</td></tr>';
    return;
  }

  listaGastosSrv.forEach(g => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center">${g.fecha_gasto || "-"}</td>
      <td class="text-center"><span class="badge bg-secondary">${g.categoria}</span></td>
      <td>${g.numero_factura || "-"}</td>
      <td>${g.descripcion}</td>
      <td class="text-end fw-bold text-danger">$${Number(g.monto || 0).toFixed(2)}</td>
      <td class="text-center">
        ${g.foto_factura_url ? `<a href="${g.foto_factura_url}" target="_blank" class="btn btn-sm btn-outline-primary py-0 px-2">📷 Ver</a>` : "-"}
      </td>
      <td class="text-center">
        <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-gas="${g.id}">🗑️</button>
      </td>
    `;
    tr.querySelector(`[data-del-gas="${g.id}"]`).addEventListener("click", async () => {
      await supabase.from("crm_servicios_gastos").delete().eq("id", g.id);
      await cargarDetallesServicioEventual();
    });
    tbody.appendChild(tr);
  });
}

// =====================================================================
// SUBPESTAÑA 6: EN PROCESO Y CIERRE DE CAMPO (RECIBÍ CONFORME)
// =====================================================================
function renderizarSub6Cierre(srv) {
  const alerta = document.getElementById("alertaEsperaBodega");
  const btn = document.getElementById("btnCulminarCampoEv");

  alerta.style.display = srv.bodega_entregado ? "none" : "block";
  btn.disabled = !srv.bodega_entregado;

  document.getElementById("cieNombreRecibe").value = srv.recibi_conforme_nombre || "";
  document.getElementById("cieCedulaRecibe").value = srv.recibi_conforme_cedula || "";

  const prev = document.getElementById("previewRecibiConforme");
  if (srv.foto_recibi_conforme_url) {
    document.getElementById("imgRecibiConformeGuardado").src = srv.foto_recibi_conforme_url;
    prev.style.display = "block";
  } else {
    prev.style.display = "none";
  }
}

async function culminarServicioEnCampo(e) {
  e.preventDefault();
  const srv = obtenerServicioActivo();
  if (!srv) return;

  if (!fotoRecibiBase64 && !srv.foto_recibi_conforme_url) {
    alert("Debe subir la foto del documento físico 'Recibí Conforme' firmado.");
    return;
  }

  const btn = document.getElementById("btnCulminarCampoEv");
  btn.disabled = true;
  btn.innerText = "Cerrando servicio en campo...";

  try {
    let urlRecibi = srv.foto_recibi_conforme_url || "";
    if (fotoRecibiBase64) {
      urlRecibi = await subirFotoHisopadoStorage(fotoRecibiBase64, `CIERRE_${srv.codigo_servicio}`, "RECIBI_CONFORME");
    }

    const ambosCerrados = Boolean(srv.bodega_cerrado);
    const nuevoFlujo = ambosCerrados ? "TERMINADO_FACTURAR" : "CULMINADO_CAMPO";

    const updatePayload = {
      recibi_conforme_nombre: document.getElementById("cieNombreRecibe").value.trim().toUpperCase(),
      recibi_conforme_cedula: document.getElementById("cieCedulaRecibe").value.trim().toUpperCase(),
      foto_recibi_conforme_url: urlRecibi,
      campo_cerrado: true,
      estado_flujo: nuevoFlujo
    };
    if (ambosCerrados) updatePayload.estado_servicio = "REALIZADO";

    const { error } = await supabase.from("crm_servicios").update(updatePayload).eq("id", srv.id);
    if (error) throw error;

    if (ambosCerrados && srv.cotizacion_id) {
      await supabase.from("crm_cotizaciones").update({ estado: "REALIZADO" }).eq("id", srv.cotizacion_id);
    }

    fotoRecibiBase64 = "";
    document.getElementById("cieFotoRecibi").value = "";
    mostrarAviso("🏁 Servicio culminado en campo. Trazabilidad de Supervisión finalizada.");
    await cargarModuloEventuales(srv.id);
  } catch (err) {
    alert("Error al cerrar servicio: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "🏁 DAR POR CULMINADO EL SERVICIO EN CAMPO";
  }
}

// =====================================================================
// SUBPESTAÑA 7: INFORME FINAL DEL SERVICIO (MÁX. 6 FOTOS + PDF)
// =====================================================================
function renderizarSub7Informe(srv) {
  document.getElementById("infObservaciones").value = srv.informe_final_observaciones || "";
  fotosInformeActual = Array.isArray(srv.fotos_informe_final) ? [...srv.fotos_informe_final] : [];
  dibujarGaleriaInforme();
}

function dibujarGaleriaInforme() {
  const cont = document.getElementById("galeriaFotosInforme");
  document.getElementById("lblContadorFotosInf").innerText = `${fotosInformeActual.length} / 6 fotos cargadas`;
  cont.innerHTML = "";

  fotosInformeActual.forEach((url, idx) => {
    const col = document.createElement("div");
    col.className = "col-6 col-md-2 text-center";
    col.innerHTML = `
      <img src="${url}" class="foto-thumb-inf mb-1">
      <button type="button" class="btn btn-sm btn-outline-danger py-0 w-100" data-quitar-foto="${idx}">Quitar</button>
    `;
    col.querySelector(`[data-quitar-foto="${idx}"]`).addEventListener("click", () => {
      fotosInformeActual.splice(idx, 1);
      dibujarGaleriaInforme();
    });
    cont.appendChild(col);
  });
}

async function procesarFotosInformeFinal(e) {
  const srv = obtenerServicioActivo();
  if (!srv) return;
  const archivos = Array.from(e.target.files || []);
  const disponibles = 6 - fotosInformeActual.length;

  if (disponibles <= 0) {
    alert("Ya alcanzó el máximo de 6 fotos para el informe final.");
    e.target.value = "";
    return;
  }

  const seleccion = archivos.slice(0, disponibles);
  for (const file of seleccion) {
    const b64 = await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const escala = img.width > 900 ? 900 / img.width : 1;
          canvas.width = Math.round(img.width * escala);
          canvas.height = Math.round(img.height * escala);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
    const urlSubida = await subirFotoHisopadoStorage(b64, `INFORME_${srv.codigo_servicio}`, `FOTO_${Date.now()}`);
    if (urlSubida) fotosInformeActual.push(urlSubida);
  }

  e.target.value = "";
  dibujarGaleriaInforme();
}

async function guardarInformeFinalServicio() {
  const srv = obtenerServicioActivo();
  if (!srv) return;

  const { error } = await supabase
    .from("crm_servicios")
    .update({
      informe_final_observaciones: document.getElementById("infObservaciones").value.trim(),
      fotos_informe_final: fotosInformeActual
    })
    .eq("id", srv.id);

  if (error) {
    alert("Error al guardar informe: " + error.message);
    return;
  }
  mostrarAviso("💾 Informe final y fotografías guardados correctamente.");
  await cargarModuloEventuales(srv.id);
}

function generarPdfInformeFinal() {
  const srv = obtenerServicioActivo();
  if (!srv) return;

  const obs = document.getElementById("infObservaciones").value.trim() || "Servicio ejecutado conforme a los protocolos establecidos.";
  const fotosHTML = fotosInformeActual.map((u, i) => `
    <div style="border:1px solid #cbd5e1;padding:6px;border-radius:6px;text-align:center;">
      <img src="${u}" style="width:100%;height:190px;object-fit:cover;border-radius:4px;">
      <div style="font-size:10px;margin-top:4px;font-weight:bold;">Evidencia Fotográfica #${i + 1}</div>
    </div>
  `).join("");

  const win = window.open("", "_blank");
  win.document.write(`
    <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>Informe Final - ${srv.codigo_servicio}</title>
    <style>
      body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;font-size:12px}
      .box{border:1px solid #cbd5e1;padding:12px;border-radius:6px;margin-bottom:14px;background:#f8fafc}
      .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:10px}
    </style></head><body>
      <h2 style="margin:0 0 6px 0;">INFORME FINAL DE SERVICIO — ${srv.codigo_servicio}</h2>
      <div class="box">
        <strong>Cliente:</strong> ${srv.cliente_nombre} | <strong>Punto:</strong> ${srv.nombre_punto} (${srv.ciudad})<br>
        <strong>Supervisor Responsable:</strong> ${srv.supervisor_nombre || "-"} | <strong>Recibido por:</strong> ${srv.recibi_conforme_nombre || "-"}
      </div>
      <div class="box"><strong>Resumen Técnico / Observaciones:</strong><br>${obs}</div>
      <h4>REGISTRO FOTOGRÁFICO DE EJECUCIÓN</h4>
      <div class="grid">${fotosHTML || "<div>Sin fotografías adjuntas.</div>"}</div>
      <script>window.print();<\/script>
    </body></html>
  `);
  win.document.close();
}

// =====================================================================
// MÓDULO 2: CONTRATOS FIJOS (SEMÁFORO EN VIVO Y NOVEDADES - RPC SEGURO)
// =====================================================================
async function iniciarContratosSupervision() {
  const rolActual = homologarRol(sesion.rol);
  contratos = await obtenerContratosAutorizados(sesion.id, rolActual);

  const sel = document.getElementById("supContrato");
  sel.innerHTML = "";

  if (contratos.length === 0) {
    sel.innerHTML = '<option value="">Sin contratos asignados</option>';
    return;
  }

  contratos.forEach(c => {
    sel.appendChild(new Option(`${c.nombre_cliente} [${c.codigo_contrato}]`, c.id));
  });

  await cargarPanelSupervision();
}

async function cargarPanelSupervision() {
  const contratoId = document.getElementById("supContrato").value;
  const fecha = document.getElementById("supFecha").value;
  if (!contratoId || !fecha) return;

  const { data: users, error: errUsers } = await supabase.rpc("listar_usuarios_asistencia", {
    p_contrato_id: contratoId
  });

  if (errUsers) {
    console.error("Error listando usuarios en supervisión:", errUsers.message);
  }

  usuariosContrato = users || [];

  ["supSrvAuxiliarSale", "supNovTitular"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = "";
    usuariosContrato.forEach(u => el.appendChild(new Option(u.nombre_completo, u.id)));
  });

  ["supSrvAuxiliarCubre", "supNovReemplazo"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">-- Sin reemplazo --</option>';
    usuariosContrato.forEach(u => el.appendChild(new Option(u.nombre_completo, u.id)));
  });

  await cargarSubmodulosContratosFijos(contratoId);

  const [{ data: turnos }, { data: marcaciones }] = await Promise.all([
    supabase.from("asistencia_turnos").select("*").eq("contrato_id", contratoId).eq("fecha", fecha),
    supabase.from("asistencia_marcaciones").select("*").eq("contrato_id", contratoId).eq("fecha", fecha)
  ]);

  const mapaTurnos = {};
  (turnos || []).forEach(t => (mapaTurnos[t.usuario_id] = t));
  const mapaMarc = {};
  (marcaciones || []).forEach(m => (mapaMarc[m.usuario_id] = m));

  const tbody = document.getElementById("tbodySemaforoSupervision");
  tbody.innerHTML = "";

  if (usuariosContrato.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3">No hay auxiliares registrados en este contrato.</td></tr>';
    return;
  }

  usuariosContrato.forEach(u => {
    const t = mapaTurnos[u.id];
    const m = mapaMarc[u.id];

    let semaforoHTML = '<span class="semaforo-rojo">🔴 AÚN NO TIMBRA</span>';
    if (m && m.hora_real_entrada) {
      semaforoHTML = '<span class="semaforo-verde">🟢 TIMBRÓ ASISTENCIA</span>';
    } else if (t && (t.estado_calendario === "PERMISO_MEDICO" || t.estado_calendario === "CALAMIDAD" || t.estado_calendario === "DESCANSO")) {
      semaforoHTML = `<span class="badge cal-permiso">${t.estado_calendario}</span>`;
    }

    const hEntProg = t && t.hora_entrada ? String(t.hora_entrada).slice(0, 5) : "";
    const hSalProg = t && t.hora_salida ? String(t.hora_salida).slice(0, 5) : "";
    const horarioPrevisto = (hEntProg || hSalProg) ? `${hEntProg || "--:--"} - ${hSalProg || "--:--"}` : "-";

    const horaInTxt = m && m.hora_real_entrada ? String(m.hora_real_entrada).slice(0, 5) : "-";
    const horaOutTxt = m && m.hora_real_salida ? String(m.hora_real_salida).slice(0, 5) : "-";

    const urlFotoIn = m ? (m.foto_timestamp_url || m.foto_entrada_url || "") : "";
    const urlFotoOut = m ? (m.foto_salida_url || "") : "";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="fw-bold text-dark">${u.nombre_completo}</td>
      <td class="text-center"><span class="badge bg-dark">${t ? (t.estado_calendario || "NORMAL") : "SIN TURNO"}</span></td>
      <td class="text-center fw-bold">${horarioPrevisto}</td>
      <td class="text-center">${semaforoHTML}</td>
      <td class="text-center fw-bold text-success">${horaInTxt}</td>
      <td class="text-center fw-bold text-danger">${horaOutTxt}</td>
      <td class="text-center" data-col="foto-in"></td>
      <td class="text-center" data-col="foto-out"></td>
    `;

    const celdaIn = tr.querySelector('[data-col="foto-in"]');
    if (urlFotoIn) {
      const btnIn = document.createElement("button");
      btnIn.type = "button";
      btnIn.className = "btn btn-sm btn-outline-success py-0 px-2 fw-bold";
      btnIn.textContent = "📷 IN";
      btnIn.addEventListener("click", () => {
        abrirModalFotoSupervision(urlFotoIn, `Foto Ingreso — ${u.nombre_completo}`, `${fecha} (${horaInTxt})`);
      });
      celdaIn.appendChild(btnIn);
    } else {
      celdaIn.textContent = "-";
    }

    const celdaOut = tr.querySelector('[data-col="foto-out"]');
    if (urlFotoOut) {
      const btnOut = document.createElement("button");
      btnOut.type = "button";
      btnOut.className = "btn btn-sm btn-outline-danger py-0 px-2 fw-bold";
      btnOut.textContent = "📷 OUT";
      btnOut.addEventListener("click", () => {
        abrirModalFotoSupervision(urlFotoOut, `Foto Salida — ${u.nombre_completo}`, `${fecha} (${horaOutTxt})`);
      });
      celdaOut.appendChild(btnOut);
    } else {
      celdaOut.textContent = "-";
    }

    tbody.appendChild(tr);
  });
}

function abrirModalFotoSupervision(urlFoto, titulo = "Evidencia Fotográfica", subtitulo = "") {
  if (!urlFoto) return;
  const modalEl = document.getElementById("modalVisorFotoSupervision");
  document.getElementById("modalFotoSupTitulo").innerText = titulo;
  document.getElementById("imgModalFotoSup").src = urlFoto;
  document.getElementById("modalFotoSupSubtitulo").innerText = subtitulo;
  document.getElementById("linkFotoSupOriginal").href = urlFoto;
  if (modalEl && window.bootstrap) {
    window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}
async function crearServicioYReasignarPersonal(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const fecha = document.getElementById("supFecha").value;
  const codigo = document.getElementById("supSrvCodigo").value.trim().toUpperCase();
  const nombre = document.getElementById("supSrvNombre").value.trim().toUpperCase();
  const auxSaleId = document.getElementById("supSrvAuxiliarSale").value;
  const auxCubreId = document.getElementById("supSrvAuxiliarCubre").value || null;

  const uSale = usuariosContrato.find(u => u.id === auxSaleId);
  const uCubre = usuariosContrato.find(u => u.id === auxCubreId);

  const { data: srvCreado, error } = await supabase
    .from("asistencia_servicios")
    .upsert([{
      codigo_servicio: codigo,
      nombre_servicio: nombre,
      contrato_origen_id: contratoId,
      fecha_servicio: fecha,
      creado_por: sesion ? sesion.nombre : "SUPERVISOR"
    }], { onConflict: "codigo_servicio" })
    .select()
    .single();

  if (error) {
    alert("Error al crear servicio: " + error.message);
    return;
  }

  if (uSale) {
    await supabase.from("asistencia_turnos").upsert([{
      contrato_id: contratoId,
      usuario_id: uSale.id,
      fecha,
      codigo_turno: "SRV",
      hora_entrada: "07:00",
      hora_salida: "13:00",
      horas_turno_base: 6,
      estado_calendario: "EN_SERVICIO",
      servicio_id: srvCreado.id,
      observacion: `Salió a servicio: ${nombre}`
    }], { onConflict: "usuario_id,fecha" });
  }

  if (uCubre) {
    await supabase.from("asistencia_turnos").upsert([{
      contrato_id: contratoId,
      usuario_id: uCubre.id,
      fecha,
      codigo_turno: "CUBRE",
      hora_entrada: "07:00",
      hora_salida: "19:00",
      horas_turno_base: 6,
      estado_calendario: "CUBRIENDO_TURNO",
      reemplaza_a_usuario_id: uSale ? uSale.id : null,
      observacion: `Dobla turno por salida de ${uSale ? uSale.nombre_completo : ""} a ${nombre}`
    }], { onConflict: "usuario_id,fecha" });
  }

  await supabase.from("asistencia_novedades").insert([{
    contrato_id: contratoId,
    fecha_novedad: fecha,
    tipo_novedad: "SALIDA_A_SERVICIO",
    usuario_titular_id: auxSaleId,
    usuario_reemplazo_id: auxCubreId,
    servicio_id: srvCreado.id,
    descripcion: `Servicio ${nombre} (${codigo}): Sale ${uSale ? uSale.nombre_completo : ""}${uCubre ? `, cubre/dobla ${uCubre.nombre_completo}` : ""}`,
    registrado_por: sesion ? sesion.nombre : "SUPERVISOR"
  }]);

  const urlTimbradoSrv = `${obtenerUrlRaizERP()}/asistencia-qr.html?servicio=${encodeURIComponent(codigo)}`;
  const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(urlTimbradoSrv)}`;

  document.getElementById("lblQRSupTitulo").innerText = `QR DE ASISTENCIA SERVICIO: ${nombre} [${codigo}]`;
  document.getElementById("imgQRSupServicio").src = qrImg;
  document.getElementById("linkAbrirQRSupServicio").href = urlTimbradoSrv;
  document.getElementById("cajaQRSupServicio").style.display = "block";

  mostrarAviso(`🚀 Servicio ${nombre} creado. Calendario de Nómina actualizado.`);
  await cargarPanelSupervision();
}

async function registrarPermisoOCambioSupervision(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const fechaInicio = document.getElementById("supNovFechaInicio")?.value || document.getElementById("supFecha").value;
  const fechaFin = document.getElementById("supNovFechaFin")?.value || fechaInicio;
  const tipo = document.getElementById("supNovTipo").value;
  const titularId = document.getElementById("supNovTitular").value;
  const reemplazoId = document.getElementById("supNovReemplazo").value || null;
  const desc = document.getElementById("supNovDesc").value.trim();

  if (fechaFin < fechaInicio) {
    alert("La Fecha Fin no puede ser anterior a la Fecha Inicio.");
    return;
  }

  const uTit = usuariosContrato.find(u => u.id === titularId);
  const uRee = usuariosContrato.find(u => u.id === reemplazoId);

  let urlFoto = "";
  if (fotoEvidenciaBase64 && uTit) {
    urlFoto = await subirFotoHisopadoStorage(fotoEvidenciaBase64, "SUPERVISION_EVIDENCIAS", uTit.nombre_completo);
  }

  // Construir lista de días del rango (Fecha Inicio -> Fecha Fin)
  const fechasRango = [];
  const cursor = new Date(fechaInicio + "T00:00:00");
  const limite = new Date(fechaFin + "T00:00:00");
  while (cursor <= limite) {
    fechasRango.push(cursor.toISOString().split("T")[0]);
    cursor.setDate(cursor.getDate() + 1);
  }

  const novedadesInsert = [];
  const turnosUpsert = [];

  fechasRango.forEach(fecha => {
    novedadesInsert.push({
      contrato_id: contratoId,
      fecha_novedad: fecha,
      tipo_novedad: tipo,
      usuario_titular_id: titularId,
      usuario_reemplazo_id: reemplazoId,
      descripcion: desc,
      foto_documento_url: urlFoto,
      registrado_por: sesion ? sesion.nombre : "SUPERVISOR"
    });

    turnosUpsert.push({
      contrato_id: contratoId,
      usuario_id: titularId,
      fecha,
      codigo_turno: "PERM",
      hora_entrada: "07:00",
      hora_salida: "13:00",
      horas_turno_base: 6,
      estado_calendario: tipo === "PERMISO_MEDICO" ? "PERMISO_MEDICO" : "CALAMIDAD",
      observacion: desc
    });

    if (uRee) {
      turnosUpsert.push({
        contrato_id: contratoId,
        usuario_id: uRee.id,
        fecha,
        codigo_turno: "CUBRE",
        hora_entrada: "07:00",
        hora_salida: "19:00",
        horas_turno_base: 6,
        estado_calendario: "CUBRIENDO_TURNO",
        reemplaza_a_usuario_id: titularId,
        observacion: `Cubre a ${uTit ? uTit.nombre_completo : ""}: ${desc}`
      });
    }
  });

  await supabase.from("asistencia_novedades").insert(novedadesInsert);
  await supabase.from("asistencia_turnos").upsert(turnosUpsert, { onConflict: "usuario_id,fecha" });

  fotoEvidenciaBase64 = "";
  document.getElementById("supNovFoto").value = "";
  document.getElementById("supNovDesc").value = "";
  mostrarAviso(`🔔 Notificación enviada a Nómina y Calendario actualizado (${fechasRango.length} día(s)).`);
  await cargarPanelSupervision();
}

function iniciarSuscripcionEnVivo() {
  supabase
    .channel("erp-supervision-vivo")
    .on("postgres_changes", { event: "*", schema: "public", table: "asistencia_marcaciones" }, () => cargarPanelSupervision())
    .subscribe();
}
// =====================================================================
// SUBPESTAÑAS 2 A 5 DE CONTRATOS FIJOS (FILTRO DIARIO/SEMANAL/MENSUAL)
// =====================================================================
function obtenerRangoFechasSup() {
  const tipo = document.getElementById("supPeriodoTipo")?.value || "SEMANAL";
  const fechaRef = document.getElementById("supFecha")?.value || new Date().toISOString().split("T")[0];
  const mesRef = document.getElementById("supMes")?.value || fechaRef.slice(0, 7);

  if (tipo === "DIARIO") {
    return { inicio: fechaRef, fin: fechaRef, etiqueta: fechaRef };
  }
  if (tipo === "MENSUAL") {
    const [a, m] = mesRef.split("-").map(Number);
    const ult = new Date(a, m, 0).getDate();
    return {
      inicio: `${mesRef}-01`,
      fin: `${mesRef}-${String(ult).padStart(2, "0")}`,
      etiqueta: `Mes ${mesRef}`
    };
  }
  // SEMANAL (Lunes a Domingo de la fecha seleccionada)
  const d = new Date(fechaRef + "T00:00:00");
  const dia = d.getDay();
  const diffLunes = dia === 0 ? -6 : 1 - dia;
  const lunes = new Date(d);
  lunes.setDate(d.getDate() + diffLunes);
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  const ini = lunes.toISOString().split("T")[0];
  const fin = domingo.toISOString().split("T")[0];
  return { inicio: ini, fin, etiqueta: `${ini.slice(5)} al ${fin.slice(5)}` };
}

async function cargarSubmodulosContratosFijos(contratoId) {
  const rango = obtenerRangoFechasSup();
  const lblRango = document.getElementById("lblRangoFechasSup");
  if (lblRango) lblRango.innerText = rango.etiqueta;

  // Poblar selector de auxiliares del Checklist (Subpestaña 3)
  const selChkAux = document.getElementById("chkSelAuxiliar");
  if (selChkAux) {
    selChkAux.innerHTML = "";
    usuariosContrato.forEach(u => selChkAux.appendChild(new Option(u.nombre_completo, u.id)));
  }

  // Cargar áreas del contrato para Cronograma DT (Subpestaña 2)
  const { data: areas } = await supabase
    .from("trazabilidad_areas")
    .select("id, piso, nombre_area")
    .eq("contrato_id", contratoId)
    .eq("activo", true)
    .order("piso")
    .order("nombre_area");

  areasContratoFijo = areas || [];
  const selArea = document.getElementById("dtSelArea");
  if (selArea) {
    selArea.innerHTML = '<option value="">-- Seleccione área --</option>';
    areasContratoFijo.forEach(a => {
      selArea.appendChild(new Option(`${a.piso} — ${a.nombre_area}`, a.id));
    });
  }

  await Promise.all([
    cargarCronogramaDT(contratoId, rango),
    cargarChecklistsSupervision(contratoId, rango),
    cargarNovedadesSeguimiento(contratoId, rango),
    cargarTrabajosExtras(contratoId, rango)
  ]);
}

// --- SUBPESTAÑA 2: CRONOGRAMA DT Y REAGENDAMIENTOS ---
let cacheCronogramaDT = [];
async function guardarProgramacionDT(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const areaId = document.getElementById("dtSelArea").value;
  const fecha = document.getElementById("dtFechaProg").value;
  const obs = document.getElementById("dtObs").value.trim();
  const areaObj = areasContratoFijo.find(a => a.id === areaId);
  if (!contratoId || !areaObj || !fecha) return;

  const { error } = await supabase.from("sup_cronograma_dt").insert([{
    contrato_id: contratoId,
    area_id: areaObj.id,
    piso: areaObj.piso,
    nombre_area: areaObj.nombre_area,
    supervisor_id: sesion?.id || null,
    supervisor_nombre: sesion?.nombre || "SUPERVISOR",
    fecha_programada: fecha,
    estado: "PROGRAMADA",
    observaciones: obs
  }]);

  if (error) return alert("Error al programar DT: " + error.message);
  document.getElementById("dtObs").value = "";
  mostrarAviso("🧼 Desinfección Terminal agregada al cronograma.");
  await cargarCronogramaDT(contratoId, obtenerRangoFechasSup());
}
async function cargarCronogramaDT(contratoId, rango) {
  const [{ data: progData }, { data: limpData }] = await Promise.all([
    supabase
      .from("sup_cronograma_dt")
      .select("*")
      .eq("contrato_id", contratoId)
      .gte("fecha_programada", rango.inicio)
      .lte("fecha_programada", rango.fin)
      .order("fecha_programada", { ascending: true }),
    supabase
      .from("trazabilidad_registros_limpieza")
      .select("fecha_registro, piso, nombre_area, tipo_limpieza, auxiliar_nombre")
      .eq("contrato_id", contratoId)
      .gte("fecha_registro", rango.inicio)
      .lte("fecha_registro", rango.fin)
  ]);

  const filas = progData || [];
  const terminalesQR = (limpData || []).filter(l =>
    (l.tipo_limpieza || "").toUpperCase().includes("TERMINAL")
  );

  // Cruce automático: si el auxiliar marcó TERMINAL ese día en esa área -> pasar a EJECUTADA
  const idsAutoCompletados = [];
  filas.forEach(r => {
    if (r.estado === "PROGRAMADA") {
      const match = terminalesQR.find(l =>
        l.fecha_registro === r.fecha_programada &&
        (l.piso || "").trim().toUpperCase() === (r.piso || "").trim().toUpperCase() &&
        (l.nombre_area || "").trim().toUpperCase() === (r.nombre_area || "").trim().toUpperCase()
      );
      if (match) {
        r.estado = "EJECUTADA";
        r.observaciones = `Realizada por ${match.auxiliar_nombre || "Auxiliar"} (Auto QR)`;
        idsAutoCompletados.push({ id: r.id, obs: r.observaciones });
      }
    }
  });

  if (idsAutoCompletados.length > 0) {
    await Promise.all(idsAutoCompletados.map(item =>
      supabase.from("sup_cronograma_dt")
        .update({ estado: "EJECUTADA", observaciones: item.obs })
        .eq("id", item.id)
    ));
  }

  cacheCronogramaDT = filas;

  const ahora = new Date();
  const hoyISO = ahora.getFullYear() + "-" + String(ahora.getMonth() + 1).padStart(2, "0") + "-" + String(ahora.getDate()).padStart(2, "0");
  const esFinDeDia = ahora.getHours() >= 18;

  document.getElementById("kpiDtProg").innerText = `${filas.filter(x => x.estado === "PROGRAMADA").length} Pend.`;
  document.getElementById("kpiDtEjec").innerText = `${filas.filter(x => x.estado === "EJECUTADA").length} Realiz.`;
  document.getElementById("kpiDtReag").innerText = `${filas.filter(x => x.estado === "REAGENDADA").length} Reag.`;

  const tbody = document.getElementById("tbodySupCronogramaDT");
  tbody.innerHTML = "";
  if (filas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-3">Sin desinfecciones terminales programadas en este periodo.</td></tr>';
    return;
  }

  filas.forEach(r => {
    const vencida = r.estado === "PROGRAMADA" && (
      r.fecha_programada < hoyISO || (r.fecha_programada === hoyISO && esFinDeDia)
    );

    let badge = '<span class="badge bg-primary">📅 PROGRAMADA - PENDIENTE</span>';
    if (r.estado === "EJECUTADA") {
      badge = '<span class="badge bg-success">✅ REALIZADA (AUTO QR)</span>';
    } else if (r.estado === "REAGENDADA") {
      badge = '<span class="badge bg-warning text-dark">🔄 REAGENDADA</span>';
    } else if (vencida) {
      badge = '<span class="badge bg-danger">🔴 ALERTA: NO REALIZADA</span>';
    }

    const detalleReag = r.estado === "REAGENDADA"
      ? `<div class="text-danger fw-bold">${r.motivo_reagendamiento || "-"}</div><small class="text-primary">Nueva fecha: ${r.fecha_reagendada || "-"}</small>`
      : (r.observaciones || "-");

    const tr = document.createElement("tr");
    if (vencida) tr.className = "table-danger";
    tr.innerHTML = `
      <td class="text-center fw-bold">${r.fecha_programada}</td>
      <td><strong>${r.piso}</strong> — ${r.nombre_area}</td>
      <td class="text-center">${badge}</td>
      <td class="small">${detalleReag}</td>
      <td class="text-center">
        ${r.estado === "EJECUTADA"
          ? '<span class="text-success small fw-bold">✔ Sincronizado</span>'
          : `<button type="button" class="btn btn-sm ${vencida ? "btn-danger" : "btn-outline-warning text-dark"} py-0 px-2 fw-bold" data-dt-reag="${r.id}">
              ${vencida ? "⚠️ Justificar" : "🔄 Reagendar"}
            </button>`}
      </td>
    `;

    tr.querySelector(`[data-dt-reag="${r.id}"]`)?.addEventListener("click", () => abrirModalReagendarDT(r));
    tbody.appendChild(tr);
  });
}

function abrirModalReagendarDT(r) {
  document.getElementById("reagDtId").value = r.id;
  document.getElementById("reagDtArea").innerText = `${r.piso} — ${r.nombre_area}`;
  document.getElementById("reagDtFechaOrig").innerText = r.fecha_programada;
  document.getElementById("reagDtMotivo").value = "";
  document.getElementById("reagDtMotivoOtro").value = "";
  document.getElementById("boxReagDtOtro").style.display = "none";

  // Sugerir el día siguiente por defecto
  const d = new Date(r.fecha_programada + "T00:00:00");
  d.setDate(d.getDate() + 1);
  document.getElementById("reagDtNuevaFecha").value = d.toISOString().split("T")[0];

  new window.bootstrap.Modal(document.getElementById("modalReagendarDT")).show();
}

async function guardarReagendamientoDT(e) {
  e.preventDefault();
  const id = document.getElementById("reagDtId").value;
  const r = cacheCronogramaDT.find(x => x.id === id);
  if (!r) return;

  const selMotivo = document.getElementById("reagDtMotivo").value;
  const otroTxt = document.getElementById("reagDtMotivoOtro").value.trim();
  const motivoFinal = selMotivo === "OTRO" ? (otroTxt || "OTRO") : selMotivo;
  const nuevaFecha = document.getElementById("reagDtNuevaFecha").value;

  await supabase.from("sup_cronograma_dt").update({
    estado: "REAGENDADA",
    motivo_reagendamiento: motivoFinal,
    fecha_reagendada: nuevaFecha
  }).eq("id", r.id);

  // Crear seguimiento automático en la nueva fecha
  await supabase.from("sup_cronograma_dt").insert([{
    contrato_id: r.contrato_id,
    area_id: r.area_id,
    piso: r.piso,
    nombre_area: r.nombre_area,
    supervisor_id: sesion?.id || null,
    supervisor_nombre: sesion?.nombre || "SUPERVISOR",
    fecha_programada: nuevaFecha,
    estado: "PROGRAMADA",
    observaciones: `Reagendada desde ${r.fecha_programada} (${motivoFinal})`
  }]);

  window.bootstrap.Modal.getInstance(document.getElementById("modalReagendarDT"))?.hide();
  mostrarAviso("🔄 Motivo registrado y DT reagendada para seguimiento.");
  await cargarCronogramaDT(r.contrato_id, obtenerRangoFechasSup());
}

// --- SUBPESTAÑA 3: CONTROL DE SUPERVISIÓN (CHECKLIST POR AUXILIAR) ---
async function guardarChecklistAuxiliar(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const auxId = document.getElementById("chkSelAuxiliar").value;
  const fecha = document.getElementById("chkFechaEval").value;
  const obs = document.getElementById("chkObs").value.trim();
  const uAux = usuariosContrato.find(u => u.id === auxId);
  if (!contratoId || !uAux) return;

  const checks = Array.from(document.querySelectorAll(".chk-item-sup"));
  const items = {};
  let cumplidos = 0;
  checks.forEach(c => {
    items[c.value] = c.checked;
    if (c.checked) cumplidos++;
  });
  const pct = checks.length > 0 ? Math.round((cumplidos / checks.length) * 100) : 0;

  const { error } = await supabase.from("sup_checklist_auxiliares").insert([{
    contrato_id: contratoId,
    supervisor_id: sesion?.id || null,
    supervisor_nombre: sesion?.nombre || "SUPERVISOR",
    auxiliar_id: uAux.id,
    auxiliar_nombre: uAux.nombre_completo,
    fecha,
    items,
    porcentaje_cumplimiento: pct,
    observaciones: obs
  }]);

  if (error) return alert("Error al guardar checklist: " + error.message);
  document.getElementById("chkObs").value = "";
  mostrarAviso(`✅ Control de supervisión guardado (${pct}% cumplimiento).`);
  await cargarChecklistsSupervision(contratoId, obtenerRangoFechasSup());
}

async function cargarChecklistsSupervision(contratoId, rango) {
  const { data } = await supabase
    .from("sup_checklist_auxiliares")
    .select("*")
    .eq("contrato_id", contratoId)
    .gte("fecha", rango.inicio)
    .lte("fecha", rango.fin)
    .order("fecha", { ascending: false });

  const tbody = document.getElementById("tbodySupChecklists");
  tbody.innerHTML = "";
  const filas = data || [];
  if (filas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-3">Sin evaluaciones registradas en este periodo.</td></tr>';
    return;
  }

  filas.forEach(r => {
    const pct = Number(r.porcentaje_cumplimiento || 0);
    const color = pct >= 85 ? "bg-success" : (pct >= 60 ? "bg-warning text-dark" : "bg-danger");
    tbody.insertAdjacentHTML("beforeend", `<tr>
      <td class="text-center fw-bold">${r.fecha}</td>
      <td class="fw-bold">${r.auxiliar_nombre}</td>
      <td class="text-center"><span class="badge ${color}">${pct}%</span></td>
      <td>${r.observaciones || "Sin novedades"}</td>
      <td class="text-center small">${r.supervisor_nombre || "-"}</td>
    </tr>`);
  });
}

// --- SUBPESTAÑA 4: NOVEDADES Y SEGUIMIENTO (CON FOTO Y CIERRE) ---
async function guardarNovedadSeguimiento(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const btn = document.getElementById("btnGuardarNovSeg");
  btn.disabled = true;
  btn.innerText = "Guardando...";

  try {
    let urlFoto = "";
    if (fotoNovSegBase64) {
      urlFoto = await subirFotoHisopadoStorage(fotoNovSegBase64, "SUP_NOVEDADES_SEG", `NOV_${Date.now()}`);
    }

    const { error } = await supabase.from("sup_novedades_seguimiento").insert([{
      contrato_id: contratoId,
      supervisor_id: sesion?.id || null,
      supervisor_nombre: sesion?.nombre || "SUPERVISOR",
      fecha_hallazgo: document.getElementById("novSegFecha").value,
      fecha_estimada_cierre: document.getElementById("novSegFechaEst").value || null,
      area_ubicacion: document.getElementById("novSegArea").value.trim().toUpperCase(),
      descripcion: document.getElementById("novSegDesc").value.trim(),
      foto_url: urlFoto,
      estado: "ABIERTA"
    }]);
    if (error) throw error;

    fotoNovSegBase64 = "";
    document.getElementById("novSegFoto").value = "";
    document.getElementById("novSegDesc").value = "";
    mostrarAviso("⚠️ Novedad registrada para seguimiento.");
    await cargarNovedadesSeguimiento(contratoId, obtenerRangoFechasSup());
  } catch (err) {
    alert("Error al guardar novedad: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "💾 Registrar Novedad";
  }
}

async function cargarNovedadesSeguimiento(contratoId, rango) {
  const { data } = await supabase
    .from("sup_novedades_seguimiento")
    .select("*")
    .eq("contrato_id", contratoId)
    .gte("fecha_hallazgo", rango.inicio)
    .lte("fecha_hallazgo", rango.fin)
    .order("fecha_hallazgo", { ascending: false });

  const filas = data || [];
  document.getElementById("kpiNovAbiertas").innerText = `${filas.filter(x => x.estado !== "CERRADA").length} Abiertas`;
  document.getElementById("kpiNovCerradas").innerText = `${filas.filter(x => x.estado === "CERRADA").length} Cerradas`;

  const tbody = document.getElementById("tbodySupNovedadesSeg");
  tbody.innerHTML = "";
  if (filas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">Sin novedades registradas en este periodo.</td></tr>';
    return;
  }

  filas.forEach(r => {
    const esCerrada = r.estado === "CERRADA";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center fw-bold">${r.fecha_hallazgo}</td>
      <td class="fw-semibold">${r.area_ubicacion || "-"}</td>
      <td>${r.descripcion}${r.observacion_cierre ? `<div class="text-success small fw-bold">Cierre: ${r.observacion_cierre}</div>` : ""}</td>
      <td class="text-center">${r.fecha_estimada_cierre || "-"}</td>
      <td class="text-center">${r.foto_url ? `<a href="${r.foto_url}" target="_blank" class="btn btn-sm btn-outline-primary py-0 px-2">📷 Ver</a>` : "-"}</td>
      <td class="text-center"><span class="badge ${esCerrada ? "bg-success" : "bg-danger"}">${r.estado}</span></td>
      <td class="text-center">
        ${esCerrada
          ? `<small class="text-muted">${r.fecha_cierre_real || "OK"}</small>`
          : `<button type="button" class="btn btn-sm btn-success py-0 px-2 fw-bold" data-cerrar-nov="${r.id}">✓ Cerrar</button>`}
      </td>
    `;
    tr.querySelector(`[data-cerrar-nov="${r.id}"]`)?.addEventListener("click", async () => {
      const obsCierre = prompt("Detalle / solución de cierre de la novedad:") || "Solucionado";
      const hoy = new Date().toISOString().split("T")[0];
      await supabase.from("sup_novedades_seguimiento").update({
        estado: "CERRADA",
        fecha_cierre_real: hoy,
        observacion_cierre: obsCierre.trim()
      }).eq("id", r.id);
      mostrarAviso("✅ Novedad cerrada correctamente.");
      await cargarNovedadesSeguimiento(contratoId, obtenerRangoFechasSup());
    });
    tbody.appendChild(tr);
  });
}

// --- SUBPESTAÑA 5: TRABAJOS EXTRAS Y SEGUIMIENTO ---
async function guardarTrabajoExtra(e) {
  e.preventDefault();
  const contratoId = document.getElementById("supContrato").value;
  const { error } = await supabase.from("sup_trabajos_extras").insert([{
    contrato_id: contratoId,
    supervisor_id: sesion?.id || null,
    supervisor_nombre: sesion?.nombre || "SUPERVISOR",
    fecha_posible: document.getElementById("extFechaPosible").value,
    actividad: document.getElementById("extActividad").value.trim(),
    responsable: document.getElementById("extResponsable").value.trim().toUpperCase(),
    observaciones: document.getElementById("extObs").value.trim(),
    estado: "PENDIENTE"
  }]);

  if (error) return alert("Error al guardar trabajo extra: " + error.message);
  document.getElementById("extActividad").value = "";
  document.getElementById("extObs").value = "";
  mostrarAviso("🛠️ Trabajo extra registrado.");
  await cargarTrabajosExtras(contratoId, obtenerRangoFechasSup());
}

async function cargarTrabajosExtras(contratoId, rango) {
  const { data } = await supabase
    .from("sup_trabajos_extras")
    .select("*")
    .eq("contrato_id", contratoId)
    .gte("fecha_posible", rango.inicio)
    .lte("fecha_posible", rango.fin)
    .order("fecha_posible", { ascending: true });

  const filas = data || [];
  document.getElementById("kpiExtPend").innerText = `${filas.filter(x => x.estado !== "CONCLUIDO").length} Pendientes`;
  document.getElementById("kpiExtConc").innerText = `${filas.filter(x => x.estado === "CONCLUIDO").length} Concluidos`;

  const tbody = document.getElementById("tbodySupTrabajosExtras");
  tbody.innerHTML = "";
  if (filas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">Sin trabajos extras registrados en este periodo.</td></tr>';
    return;
  }

  filas.forEach(r => {
    const ok = r.estado === "CONCLUIDO";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center fw-bold">${r.fecha_posible || "-"}</td>
      <td class="fw-bold">${r.actividad}</td>
      <td class="text-center">${r.responsable || "-"}</td>
      <td class="text-center"><span class="badge ${ok ? "bg-success" : "bg-warning text-dark"}">${r.estado}</span></td>
      <td>${r.observaciones || "-"}</td>
      <td class="text-center">
        ${ok
          ? `<small class="text-muted">${r.fecha_ejecucion || "OK"}</small>`
          : `<button type="button" class="btn btn-sm btn-success py-0 px-2 fw-bold" data-cerrar-ext="${r.id}">✓ Concluir</button>`}
      </td>
    `;
    tr.querySelector(`[data-cerrar-ext="${r.id}"]`)?.addEventListener("click", async () => {
      const hoy = new Date().toISOString().split("T")[0];
      await supabase.from("sup_trabajos_extras").update({
        estado: "CONCLUIDO",
        fecha_ejecucion: hoy
      }).eq("id", r.id);
      mostrarAviso("✅ Trabajo extra marcado como concluido.");
      await cargarTrabajosExtras(contratoId, obtenerRangoFechasSup());
    });
    tbody.appendChild(tr);
  });

  

}

