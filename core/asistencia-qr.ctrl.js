// =====================================================================
// ARCHIVO: core/asistencia-qr.ctrl.js
// Cámara Timestamp en Vivo, Geocerca GPS y Validación Automática IN/OUT
// =====================================================================
import { supabase, subirFotoHisopadoStorage } from "./supabaseClient.js";

const TARIFA_HORA_ADICIONAL_PUNTO = 2.01;
const TARIFA_HORA_FIN_DE_OBRA = 2.34;
const TOPE_PAGO_FERIADO_8H = 22.00;
const TARIFA_HORA_FERIADO = 2.75; // $22.00 / 8 horas
const META_HORAS_MENSUAL_ESPECIALES = 160;

let contratoActivo = null;
let servicioActivo = null;
let mapaContratos = {};
let latUsuario = null;
let lngUsuario = null;
let distanciaActualMetros = 0;
let dentroDeGeocerca = true;
let imagenRespaldoCargada = null;

let usuarioValidado = null;
let marcacionPreviaHoy = null;
let turnoDiaHoy = null;
let esFeriadoCalendarioHoy = false;

document.addEventListener("DOMContentLoaded", async () => {
  iniciarRelojVivo();
  await encenderCamaraFrontal();
  iniciarMonitoreoGPS();
  await detectarOrigenQR();

  document.getElementById("selPuntoOperativo").addEventListener("change", e => {
    contratoActivo = mapaContratos[e.target.value] || null;
    if (contratoActivo) {
      document.getElementById("lblUbicacionNombre").innerText = `📍 PUNTO: ${contratoActivo.nombre_cliente}`;
      evaluarGeocercaGPS();
    }
  });

  document.getElementById("btnValidarPin").addEventListener("click", validarEstadoAsistenciaAuxiliar);
  document.getElementById("formTerminalAsistencia").addEventListener("submit", registrarMarcacionTimestamp);
});

function iniciarRelojVivo() {
  const tick = () => {
    const ahora = new Date();
    document.getElementById("lblRelojTimestamp").innerText =
      `⏱️ ${ahora.toLocaleDateString("es-EC")} — ${ahora.toLocaleTimeString("es-EC")}`;
  };
  tick();
  setInterval(tick, 1000);
}

async function encenderCamaraFrontal() {
  const video = document.getElementById("videoTimestamp");
  const fallbackBox = document.getElementById("cajaCamaraNativaFallback");
  const fileInput = document.getElementById("fileFotoNativa");

  if (fileInput) {
    fileInput.addEventListener("change", e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          imagenRespaldoCargada = img;
          document.getElementById("lblEstadoGeocerca").innerText = "✅ Fotografía cargada lista para estampar Timestamp.";
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Cámara en vivo requiere HTTPS");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    video.srcObject = stream;
  } catch (err) {
    if (fallbackBox) fallbackBox.style.display = "block";
    document.getElementById("lblEstadoGeocerca").innerText = "📱 Modo Prueba / Celular IP: Use el botón amarillo o timbre directo.";
  }
}

function iniciarMonitoreoGPS() {
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition(
    pos => {
      latUsuario = pos.coords.latitude;
      lngUsuario = pos.coords.longitude;
      evaluarGeocercaGPS();
    },
    () => {
      document.getElementById("lblEstadoGeocerca").innerText = "⚠️ Active la ubicación GPS de su celular.";
    },
    { enableHighAccuracy: true }
  );
}

function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function evaluarGeocercaGPS() {
  if (!latUsuario || !lngUsuario) return;

  if (contratoActivo && contratoActivo.latitud && contratoActivo.longitud) {
    distanciaActualMetros = calcularDistanciaMetros(
      latUsuario,
      lngUsuario,
      Number(contratoActivo.latitud),
      Number(contratoActivo.longitud)
    );
    const radioPermitido = Number(contratoActivo.radio_metros || 150);
    dentroDeGeocerca = distanciaActualMetros <= radioPermitido;

    document.getElementById("lblEstadoGeocerca").innerText = dentroDeGeocerca
      ? `✅ DENTRO DE GEOCERCA (${distanciaActualMetros}m / Radio: ${radioPermitido}m)`
      : `⛔ FUERA DE RANGO (${distanciaActualMetros}m / Máx permitido: ${radioPermitido}m)`;
  } else {
    dentroDeGeocerca = true;
    document.getElementById("lblEstadoGeocerca").innerText =
      `📍 GPS: ${latUsuario.toFixed(5)}, ${lngUsuario.toFixed(5)}`;
  }
}

async function detectarOrigenQR() {
  const params = new URLSearchParams(window.location.search);
  const codContrato = (params.get("contrato") || "").trim().toUpperCase();
  const codServicio = (params.get("servicio") || "").trim().toUpperCase();

  if (codContrato) {
    document.getElementById("lblPuntoDetectado").innerText = `QR DETECTADO: ${codContrato}`;
    document.getElementById("lblUbicacionNombre").innerText = `📍 PUNTO: ${codContrato} (Valide su PIN)`;
  }

  if (codServicio) {
    document.getElementById("lblPuntoDetectado").innerText = `QR SERVICIO: ${codServicio}`;
    document.getElementById("lblUbicacionNombre").innerText = `🚀 SERVICIO: ${codServicio} (Valide su PIN)`;

    const { data: srvCRM } = await supabase
      .from("crm_servicios")
      .select("*")
      .eq("codigo_servicio", codServicio)
      .maybeSingle();

    if (srvCRM) {
      servicioActivo = {
        id: srvCRM.id,
        codigo_servicio: srvCRM.codigo_servicio,
        nombre_servicio: `${srvCRM.cliente_nombre} — ${srvCRM.nombre_punto || srvCRM.ciudad || ""}`,
        empresa_emisora: srvCRM.empresa_emisora || "CLEANINGSEC_CORP"
      };
      dentroDeGeocerca = true; // Servicios eventuales liberados de GPS
      document.getElementById("lblPuntoDetectado").innerText = `SERVICIO: ${servicioActivo.codigo_servicio}`;
      document.getElementById("lblUbicacionNombre").innerText = `🚀 ${servicioActivo.nombre_servicio}`;
      document.getElementById("lblEstadoGeocerca").innerText = "✅ Servicio Eventual: Ubicación GPS liberada.";
      return;
    }
  }

  const { data: contratos } = await supabase
    .from("trazabilidad_contratos")
    .select("*")
    .eq("activo", true)
    .order("nombre_cliente", { ascending: true });

  const lista = contratos || [];
  const sel = document.getElementById("selPuntoOperativo");
  sel.innerHTML = "";
  lista.forEach(c => {
    mapaContratos[c.codigo_contrato] = c;
    sel.appendChild(new Option(`${c.nombre_cliente} [${c.codigo_contrato}]`, c.codigo_contrato));
  });

  if (codContrato && mapaContratos[codContrato]) {
    contratoActivo = mapaContratos[codContrato];
    sel.value = codContrato;
    document.getElementById("lblPuntoDetectado").innerText = `${contratoActivo.nombre_cliente} [${codContrato}]`;
    document.getElementById("lblUbicacionNombre").innerText = `📍 PUNTO: ${contratoActivo.nombre_cliente}`;
  } else if (lista.length > 0 && !codServicio) {
    contratoActivo = lista[0];
    document.getElementById("cajaSelectorManualContrato").style.display = "block";
    document.getElementById("lblUbicacionNombre").innerText = `📍 PUNTO: ${contratoActivo.nombre_cliente}`;
  }
  evaluarGeocercaGPS();
}

async function validarEstadoAsistenciaAuxiliar() {
  const pin = document.getElementById("txtPinAuxiliar").value.trim().toUpperCase();
  const btnValidar = document.getElementById("btnValidarPin");

  
  if (!pin) {
    alert("Ingrese su PIN primero.");
    return;
  }

  btnValidar.disabled = true;
  btnValidar.innerText = "🔍 Buscando...";

  try {
    // 1. Autenticar vía Edge Function login-pin para obtener sesión JWT real (requerida por RLS)
    const { data: authResp, error: errFn } = await supabase.functions.invoke("login-pin", {
      body: { pin }
    });

    if (errFn) {
      alert("⛔ PIN incorrecto o usuario inactivo. Verifique su código con Supervisión.");
      resetFormularioTimbrado();
      return;
    }
    if (authResp?.error) {
      alert(`⛔ ${authResp.error}`);
      resetFormularioTimbrado();
      return;
    }

    // 2. Activar sesión JWT en el navegador
    if (authResp?.session?.access_token && authResp?.session?.refresh_token) {
      const { error: errSes } = await supabase.auth.setSession({
        access_token: authResp.session.access_token,
        refresh_token: authResp.session.refresh_token
      });
      if (errSes) throw errSes;
    } else if (authResp?.access_token && authResp?.refresh_token) {
      const { error: errSes } = await supabase.auth.setSession({
        access_token: authResp.access_token,
        refresh_token: authResp.refresh_token
      });
      if (errSes) throw errSes;
    }

    // Recargar contrato/geocerca ahora que ya tenemos sesión JWT activa
    // Recargar contratos/servicio con sesión JWT activa para asegurar que mapaContratos esté lleno
    if (!contratoActivo && !servicioActivo || Object.keys(mapaContratos).length === 0) {
      await detectarOrigenQR();
    }

    const user = authResp?.usuario || authResp?.user || authResp?.perfil || null;
    if (!user || !user.id) {
      alert("⛔ PIN incorrecto o usuario inactivo.");
      resetFormularioTimbrado();
      return;
    }

    usuarioValidado = user;
    document.getElementById("lblNombreAuxValidado").innerText = user.nombre_completo || user.nombre || "AUXILIAR";
    document.getElementById("cajaBotonesEvento").style.display = "block";

    const ahora = new Date();
    const hoyISO = ahora.getFullYear() + "-" + String(ahora.getMonth() + 1).padStart(2, "0") + "-" + String(ahora.getDate()).padStart(2, "0");
    const tipoUbicacion = servicioActivo ? "SERVICIO" : "PUNTO_FIJO";

    // Buscar turno de hoy
    const { data: turno } = await supabase
      .from("asistencia_turnos")
      .select("*")
      .eq("usuario_id", user.id)
      .eq("fecha", hoyISO)
      .maybeSingle();

    turnoDiaHoy = turno;

    const contratoValidacion = servicioActivo
      ? (user.contrato_base_id || servicioActivo.contrato_origen_id)
      : (contratoActivo ? contratoActivo.id : user.contrato_base_id);

    // Detectar si hoy es feriado
    const { data: feriadoHoy } = await supabase
      .from("feriados_calendario")
      .select("id")
      .eq("fecha", hoyISO)
      .maybeSingle();
    esFeriadoCalendarioHoy = Boolean(feriadoHoy);

    // Verificar si pertenece a EQUIPO ESPECIALES
    const cBase = Object.values(mapaContratos).find(c => c.id === user.contrato_base_id);
    const esEquipoEspeciales = Boolean(
      (turnoDiaHoy && turnoDiaHoy.codigo_turno === "BH") ||
      (cBase && (
        cBase.tiene_turno_especial ||
        (cBase.codigo_contrato || "").toUpperCase().includes("ESPECIAL") ||
        (cBase.nombre_cliente || "").toUpperCase().includes("ESPECIAL")
      ))
    );

    // CANDADO 1: SERVICIO EVENTUAL (Solo asignados en Supervisión o EQUIPO ESPECIALES)
    if (servicioActivo) {
      dentroDeGeocerca = true;
      if (!esEquipoEspeciales) {
        const { data: asigSrv } = await supabase
          .from("crm_servicios_personal")
          .select("id")
          .eq("servicio_id", servicioActivo.id)
          .eq("usuario_id", user.id)
          .maybeSingle();

        const autorizadoPorTurno = turnoDiaHoy && turnoDiaHoy.estado_calendario === "EN_SERVICIO";
        if (!asigSrv && !autorizadoPorTurno) {
          alert(`⛔ No estás asignado al servicio ${servicioActivo.codigo_servicio}. No te puedes registrar aquí.`);
          resetFormularioTimbrado();
          return;
        }
      }
    }
    // CANDADO 2: CONTRATO FIJO (Estricto por cronograma, cobertura o Equipo Especiales)
    else if (contratoActivo) {
      // Si hoy está asignado a un servicio eventual, NO puede timbrar en el contrato fijo
      if (turnoDiaHoy && turnoDiaHoy.estado_calendario === "EN_SERVICIO") {
        alert(`⛔ Hoy estás asignado a un SERVICIO EVENTUAL (${turnoDiaHoy.observacion || "Servicio"}). Solo puedes registrar tu asistencia en el QR de ese servicio.`);
        resetFormularioTimbrado();
        return;
      }

      if (!esEquipoEspeciales) {
        const tieneTurnoEnEsteContrato = Boolean(turnoDiaHoy && turnoDiaHoy.contrato_id === contratoActivo.id);
        const tieneTurnoEnOtroContrato = Boolean(turnoDiaHoy && turnoDiaHoy.contrato_id !== contratoActivo.id);
        const esSuBaseOSecundario = (user.contrato_base_id === contratoActivo.id || user.contrato_secundario_id === contratoActivo.id);

        if (tieneTurnoEnOtroContrato || (!tieneTurnoEnEsteContrato && !esSuBaseOSecundario)) {
          alert(`⛔ No es tu contrato asignado (${contratoActivo.nombre_cliente}). No te puedes registrar aquí.`);
          resetFormularioTimbrado();
          return;
        }
      }
    }
    // Traer marcaciones de hoy en esta sede
    let qMarc = supabase
      .from("asistencia_marcaciones")
      .select("*")
      .eq("usuario_id", user.id)
      .eq("fecha", hoyISO)
      .eq("tipo_ubicacion", tipoUbicacion)
      .order("id", { ascending: false });

    if (contratoValidacion) {
      qMarc = qMarc.eq("contrato_id", contratoValidacion);
    }

    const { data: marcaciones, error: errMarc } = await qMarc;
    if (errMarc) {
      throw new Error("Error consultando marcaciones previas: " + errMarc.message);
    }

    const turnoAbierto = (marcaciones || []).find(m => m.hora_real_entrada && !m.hora_real_salida) || null;
    const ultimoCerrado = (marcaciones && marcaciones.length > 0) ? marcaciones[0] : null;
    const esVolanteOBancoHoras = (turnoDiaHoy && turnoDiaHoy.codigo_turno === "BH") || (cBase && cBase.tiene_turno_especial);

    let marc = null;
    if (turnoAbierto) {
      marc = turnoAbierto;
    } else if (ultimoCerrado && !esVolanteOBancoHoras) {
      marc = ultimoCerrado;
    } else {
      marc = null;
    }

    marcacionPreviaHoy = marc;

    const btnIn = document.getElementById("cajaBtnEntrada");
    const btnOut = document.getElementById("cajaBtnSalida");
    const radIn = document.getElementById("evEntrada");
    const radOut = document.getElementById("evSalida");

    if (!marc) {
      btnIn.style.display = "block";
      btnOut.style.display = "none";
      radIn.checked = true;
    } else if (marc.hora_real_entrada && !marc.hora_real_salida) {
      btnIn.style.display = "none";
      btnOut.style.display = "block";
      radOut.checked = true;
    } else if (marc.hora_real_entrada && marc.hora_real_salida) {
      alert(`✅ Su jornada de hoy (${marc.hora_real_entrada.slice(0, 5)} a ${marc.hora_real_salida.slice(0, 5)}) ya está completada.`);
      resetFormularioTimbrado();
      return;
    }
  } catch (err) {
    alert("Error conectando con el servidor: " + err.message);
  } finally {
    btnValidar.disabled = false;
    btnValidar.innerText = "🔍 Validar PIN";
  }
}

function resetFormularioTimbrado() {
  document.getElementById("cajaBotonesEvento").style.display = "none";
  usuarioValidado = null;
  marcacionPreviaHoy = null;
  turnoDiaHoy = null;
}

function capturarFotoConMarcaDeAgua(nombreTrabajador, nombreLugar, evento) {
  const video = document.getElementById("videoTimestamp");
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  if (video && video.srcObject && video.videoWidth > 0) {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  } else if (imagenRespaldoCargada) {
    ctx.drawImage(imagenRespaldoCargada, 0, 0, canvas.width, canvas.height);
  } else {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#64748b";
    ctx.font = "bold 20px Arial";
    ctx.fillText("REGISTRO BIOMÉTRICO EN MODO PRUEBA", 45, 160);
  }

  const hBanda = 86;
  ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
  ctx.fillRect(0, canvas.height - hBanda, canvas.width, hBanda);

  const ahora = new Date();
  const selloTiempo = `${ahora.toLocaleDateString("es-EC")} ${ahora.toLocaleTimeString("es-EC")}`;
  const coordsTxt = latUsuario
    ? `${latUsuario.toFixed(5)}, ${lngUsuario.toFixed(5)} (${distanciaActualMetros}m)`
    : "GPS Modo Prueba Local";

  ctx.fillStyle = evento === "ENTRADA" ? "#4ade80" : "#f87171";
  ctx.font = "bold 14px Arial";
  ctx.fillText(`⏱️ ${evento}: ${selloTiempo}`, 12, canvas.height - 60);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Arial";
  ctx.fillText(`👤 ${nombreTrabajador}`, 12, canvas.height - 38);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "12px Arial";
  ctx.fillText(`📍 ${nombreLugar} | GPS: ${coordsTxt}`, 12, canvas.height - 16);

  return canvas.toDataURL("image/jpeg", 0.56);
}

function calcularDiferenciaHoras(hInicio, hFin) {
  const [h1, m1] = hInicio.slice(0, 5).split(":").map(Number);
  const [h2, m2] = hFin.slice(0, 5).split(":").map(Number);
  let diff = (h2 + m2 / 60) - (h1 + m1 / 60);
  if (diff < 0) diff += 24;
  return Number(diff.toFixed(2));
}

async function registrarMarcacionTimestamp(e) {
  e.preventDefault();
  const evento = document.querySelector("input[name='radEvento']:checked").value;
  const btn = document.getElementById("btnRegistrarTimestamp");

  if (!usuarioValidado) {
    alert("Valide su PIN primero.");
    return;
  }

  if (!servicioActivo && contratoActivo && !dentroDeGeocerca) {
    alert(`⛔ DENEGADO POR GEOCERCA GPS:\nUsted se encuentra a ${distanciaActualMetros} metros del punto y el radio permitido es de ${contratoActivo.radio_metros || 150} metros.`);
    return;
  }

  btn.disabled = true;
  btn.innerText = "📸 Estampando y procesando...";

  try {
    const ahora = new Date();
    const hoyISO = ahora.getFullYear() + "-" + String(ahora.getMonth() + 1).padStart(2, "0") + "-" + String(ahora.getDate()).padStart(2, "0");
    const horaActual = String(ahora.getHours()).padStart(2, "0") + ":" + String(ahora.getMinutes()).padStart(2, "0");

    const esServicio = Boolean(servicioActivo);
    const tipoUbicacion = esServicio ? "SERVICIO" : "PUNTO_FIJO";
    const contratoIdFinal = esServicio
      ? (usuarioValidado.contrato_base_id || servicioActivo.contrato_origen_id)
      : (contratoActivo ? contratoActivo.id : usuarioValidado.contrato_base_id);
    const nombreLugar = esServicio
      ? servicioActivo.nombre_servicio
      : (contratoActivo ? contratoActivo.nombre_cliente : "PUNTO OPERATIVO");

    const fotoBase64 = capturarFotoConMarcaDeAgua(usuarioValidado.nombre_completo, nombreLugar, evento);
    const urlFotoPublica = await subirFotoHisopadoStorage(
      fotoBase64,
      esServicio ? servicioActivo.codigo_servicio : (contratoActivo ? contratoActivo.codigo_contrato : "ASISTENCIA"),
      usuarioValidado.nombre_completo
    );

    const esBH = turnoDiaHoy && turnoDiaHoy.codigo_turno === "BH";
    const hProgEnt = turnoDiaHoy ? turnoDiaHoy.hora_entrada : "07:00";
    const hProgSal = turnoDiaHoy ? turnoDiaHoy.hora_salida : "13:00";
   const horasTurnoBase = esBH
  ? 99
  : (turnoDiaHoy
      ? (turnoDiaHoy.codigo_turno === "LIBRE" ? 0 : Number(turnoDiaHoy.horas_turno_base ?? 8))
      : 8);
      
    if (evento === "ENTRADA") {
      const { error: errEnt } = await supabase
        .from("asistencia_marcaciones")
        .insert([{
          contrato_id: contratoIdFinal,
          crm_servicio_id: esServicio ? servicioActivo.id : null,
          usuario_id: usuarioValidado.id,
          usuario_nombre: usuarioValidado.nombre_completo,
          fecha: hoyISO,
          tipo_ubicacion: tipoUbicacion,
          hora_prog_entrada: hProgEnt,
          hora_prog_salida: hProgSal,
          hora_real_entrada: horaActual,
          dentro_geocerca: dentroDeGeocerca,
          distancia_metros: distanciaActualMetros,
          foto_timestamp_url: urlFotoPublica,
          estado_semaforo: "TIMBRADO_VERDE",
          observaciones: `Entrada Timestamp (${horaActual})`
        }]);

      if (errEnt) throw errEnt;
      document.getElementById("lblMensajeExito").innerText = `✓ ENTRADA REGISTRADA: ${usuarioValidado.nombre_completo} a las ${horaActual}.`;

    } else { // SALIDA
      const horaEntradaReal = marcacionPreviaHoy ? marcacionPreviaHoy.hora_real_entrada : hProgEnt;
      const horasRelojReales = calcularDiferenciaHoras(horaEntradaReal, horaActual);

      // Detectar si el turno programado contempla descuento de almuerzo (ej. 07:00-16:00 = 9h reloj, base = 8h)
      let descuentoAlmuerzo = 0;
      if (turnoDiaHoy && !esBH && turnoDiaHoy.hora_entrada && turnoDiaHoy.hora_salida) {
        const horasRelojProg = calcularDiferenciaHoras(turnoDiaHoy.hora_entrada, turnoDiaHoy.hora_salida);
        if (horasRelojProg > horasTurnoBase && horasRelojReales > 5) {
          descuentoAlmuerzo = Number((horasRelojProg - horasTurnoBase).toFixed(2));
        }
      }

      // Horas netas trabajadas (descontando almuerzo solo si aplica al turno)
      const horasReales = Math.max(0, Number((horasRelojReales - descuentoAlmuerzo).toFixed(2)));
      const esFeriadoHoy = esFeriadoCalendarioHoy || (turnoDiaHoy && (turnoDiaHoy.codigo_turno === "FERIADO" || turnoDiaHoy.estado_calendario === "FERIADO"));
      const cBaseUsu = Object.values(mapaContratos).find(c => c.id === usuarioValidado.contrato_base_id);
      const esEquipoEspeciales = (turnoDiaHoy && turnoDiaHoy.codigo_turno === "BH") ||
        (cBaseUsu && (cBaseUsu.tiene_turno_especial || (cBaseUsu.codigo_contrato || "").includes("ESPECIAL")));

      let obsSalida = `Jornada cumplida (${horasReales}h)`;
      let payloadAdicional = null;

      // CASO 1: DÍA FERIADO ASIGNADO EN EL CRONOGRAMA (Máx $22 por 8h+, o proporcional)
      if (esFeriadoHoy) {
        const horasReconocidasFeriado = Math.min(8, horasReales);
        const montoFeriado = horasReales >= 8
          ? TOPE_PAGO_FERIADO_8H
          : Number(((horasReales / 8) * TOPE_PAGO_FERIADO_8H).toFixed(2));

        obsSalida = `🎉 Feriado trabajado (${horasReales}h) -> Reconoce $${montoFeriado.toFixed(2)} en Nómina`;

        payloadAdicional = {
          contrato_id: contratoIdFinal,
          usuario_id: usuarioValidado.id,
          usuario_nombre: usuarioValidado.nombre_completo,
          fecha: hoyISO,
          tipo_registro: "FERIADO_TRABAJADO",
          origen: "AUTOMATICO_QR",
          horas_turno_base: 8,
          horas_reales_totales: horasReales,
          cantidad_horas_adicionales: Number(horasReconocidasFeriado.toFixed(2)),
          valor_unitario_usd: TARIFA_HORA_FERIADO,
          monto_total_usd: montoFeriado,
          motivo_detalle: `Jornada en Feriado (${horaEntradaReal.slice(0, 5)} a ${horaActual} — ${horasReales}h reales): ${horasReales >= 8 ? "Tope máximo 8h ($22.00)" : `Proporcional sobre 8h ($${montoFeriado.toFixed(2)})`}`,
          estado_aprobacion: "PENDIENTE"
        };

      // CASO 2: EQUIPO TRABAJOS ESPECIALES (Acumula hasta 160h del 20 al 20; el exceso va a $2.34)
      } else if (esEquipoEspeciales) {
        const hoyDate = new Date(hoyISO + "T00:00:00");
        const anioH = hoyDate.getFullYear();
        const mesH = hoyDate.getMonth();
        const diaH = hoyDate.getDate();

        let fechaInicioBH, fechaFinBH;
        if (diaH >= 20) {
          fechaInicioBH = `${anioH}-${String(mesH + 1).padStart(2, "0")}-20`;
          fechaFinBH = hoyISO;
        } else {
          const mesPasado = mesH === 0 ? 12 : mesH;
          const anioPasado = mesH === 0 ? anioH - 1 : anioH;
          fechaInicioBH = `${anioPasado}-${String(mesPasado).padStart(2, "0")}-20`;
          fechaFinBH = hoyISO;
        }

        const { data: marcMes } = await supabase
          .from("asistencia_marcaciones")
          .select("id, horas_trabajadas_reales")
          .eq("usuario_id", usuarioValidado.id)
          .gte("fecha", fechaInicioBH)
          .lte("fecha", fechaFinBH);

        const horasPreviasMes = (marcMes || [])
          .filter(m => m.id !== marcacionPreviaHoy.id)
          .reduce((acc, m) => acc + Number(m.horas_trabajadas_reales || 0), 0);

        const nuevoTotalMes = Number((horasPreviasMes + horasReales).toFixed(2));

        if (nuevoTotalMes > META_HORAS_MENSUAL_ESPECIALES) {
          const horasExtraEspeciales = horasPreviasMes >= META_HORAS_MENSUAL_ESPECIALES
            ? horasReales
            : Number((nuevoTotalMes - META_HORAS_MENSUAL_ESPECIALES).toFixed(2));

          const montoEspecial = Number((horasExtraEspeciales * TARIFA_HORA_FIN_DE_OBRA).toFixed(2));
          obsSalida = `Banco 160h superado (Ciclo 20-20 Acum: ${nuevoTotalMes}h) -> +${horasExtraEspeciales}h a Fin de Obra ($${montoEspecial.toFixed(2)})`;

          payloadAdicional = {
            contrato_id: contratoIdFinal,
            usuario_id: usuarioValidado.id,
            usuario_nombre: usuarioValidado.nombre_completo,
            fecha: hoyISO,
            tipo_registro: "HORA_FIN_DE_OBRA",
            origen: "AUTOMATICO_QR",
            horas_turno_base: META_HORAS_MENSUAL_ESPECIALES,
            horas_reales_totales: nuevoTotalMes,
            cantidad_horas_adicionales: horasExtraEspeciales,
            valor_unitario_usd: TARIFA_HORA_FIN_DE_OBRA,
            monto_total_usd: montoEspecial,
            motivo_detalle: `Excedente sobre 160h del ciclo 20-20 en ${nombreLugar} (${horaEntradaReal.slice(0, 5)} a ${horaActual} | Acumulado ciclo: ${nuevoTotalMes}h)`,
            estado_aprobacion: "PENDIENTE"
          };
        } else {
          obsSalida = `Jornada cumplida (${horasReales}h)`;
        }

      // CASO 3: CONTRATO NORMAL EN PUNTO O SERVICIO EVENTUAL (Regla de +30 min)
      } else {
        const horasExcedentes = Math.max(0, Number((horasReales - horasTurnoBase).toFixed(2)));
        const esHoraExtraValida = horasExcedentes > 0.5;

        obsSalida = esHoraExtraValida
          ? `Salida ${horaActual} (+${horasExcedentes}h enviadas a Nómina)`
          : (horasExcedentes > 0 ? `Salió tarde (+${horasExcedentes}h) - No supera 30min para extra` : `Jornada cumplida (${horasReales}h)`);

        if (esHoraExtraValida) {
          const tarifa = esServicio ? TARIFA_HORA_FIN_DE_OBRA : TARIFA_HORA_ADICIONAL_PUNTO;
          const tipoHora = esServicio ? "HORA_FIN_DE_OBRA" : "HORA_ADICIONAL_PUNTO";
          const montoTotal = Number((horasExcedentes * tarifa).toFixed(2));

          payloadAdicional = {
            contrato_id: contratoIdFinal,
            usuario_id: usuarioValidado.id,
            usuario_nombre: usuarioValidado.nombre_completo,
            fecha: hoyISO,
            tipo_registro: tipoHora,
            origen: "AUTOMATICO_QR",
            horas_turno_base: horasTurnoBase,
            horas_reales_totales: horasReales,
            cantidad_horas_adicionales: horasExcedentes,
            valor_unitario_usd: tarifa,
            monto_total_usd: montoTotal,
            motivo_detalle: `${esServicio ? `Servicio ${servicioActivo.nombre_servicio}` : "Extensión en punto"} (${horaEntradaReal.slice(0, 5)} a ${horaActual}): Reconoce ${horasExcedentes}h extra`,
            estado_aprobacion: "PENDIENTE"
          };
        }
      }

      // 1. Actualizar la salida en la sábana de marcaciones (Pestaña 3)
      const { error: errSal } = await supabase
        .from("asistencia_marcaciones")
        .update({
          hora_real_salida: horaActual,
          horas_trabajadas_reales: horasReales,
          foto_salida_url: urlFotoPublica,
          estado_semaforo: "TIMBRADO_VERDE",
          observaciones: obsSalida
        })
        .eq("id", marcacionPreviaHoy.id);

      if (errSal) throw errSal;

      // 2. Si generó pago adicional (Feriado, Exceso >160h o Extra >30min), enviarlo a Pestaña 4
if (payloadAdicional) {
  const { error: errAdic } = await supabase
    .from("asistencia_horas_adicionales")
    .insert([payloadAdicional]);

  if (errAdic) {
    console.error("Error enviando horas a Nómina:", errAdic);
    alert("⚠️ Salida guardada, pero falló el envío a Nómina: " + errAdic.message);
  }
}

      document.getElementById("lblMensajeExito").innerText = `✓ SALIDA REGISTRADA: ${usuarioValidado.nombre_completo} (${horaActual}) — Total turno: ${horasReales}h.`;
    }

    document.getElementById("imgFotoEstampada").src = fotoBase64;
    document.getElementById("cajaComprobanteTimestamp").style.display = "block";

    // 1. Apagar cámara para liberar el celular
    const video = document.getElementById("videoTimestamp");
    if (video && video.srcObject) {
      video.srcObject.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    }

    // 2. Cerrar sesión JWT temporal
    await supabase.auth.signOut();

    // 3. Mostrar pantalla limpia de confirmación tras 2.5 segundos
    setTimeout(() => {
      document.body.innerHTML = `
        <div class="d-flex flex-column justify-content-center align-items-center vh-100 text-center p-4 bg-light">
          <div class="fs-1 mb-2">✅</div>
          <h4 class="fw-bold text-success">Asistencia Registrada</h4>
          <p class="text-muted small">El registro se guardó correctamente. Ya puede cerrar esta pestaña.</p>
        </div>
      `;
    }, 2500);

  } catch (err) {
    alert("Error al registrar asistencia: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "📸 CAPTURAR TIMESTAMP Y GUARDAR";
  }
}