// Registro y validación de citas (DERCAS P.09–P.11) · port de src/py/citas.py. Requiere ISO6346.
const Citas = (() => {
  const REEFER = ['45R1', '22R1', '42R1'], ESTADO_TXT = { BL: 'Bloqueado / hold', DM: 'Dañado', RP: 'En reparación' };
  function validar(cita, ctx) {
    const errs = [], tipo = cita.tipo, externa = (cita.clase || 'EXTERNA') === 'EXTERNA';
    let falt = ['tipo', 'ventana'].filter(k => !cita[k]);
    if (externa) falt = falt.concat(['transportista', 'placa'].filter(k => !cita[k]));
    if (['INGRESO', 'PTI', 'TRASLADO_MR'].includes(tipo) && !cita.contenedor) falt.push('contenedor');
    if (falt.length) errs.push(`Faltan datos obligatorios: ${falt.join(', ')}.`);
    const cid = ISO6346.norm(cita.contenedor || '');
    if (cid && !ISO6346.valido(cid)) errs.push(`El número de contenedor ${cid} no cumple formato o dígito verificador.`);
    const v = cita.ventana;
    if (v && !ctx.ventanas.includes(v)) errs.push('No hay disponibilidad en el horario seleccionado. Elija otro slot.');
    else if (v && ctx.citas.filter(c => c.ventana === v).length >= ctx.cupo_por_ventana) errs.push('No hay disponibilidad en el horario seleccionado. Elija otro slot.');
    if (externa && cita.placa) {
      const ref = cita.contenedor || cita.booking;
      if (ctx.citas.some(c => c.placa === cita.placa && c.ventana === v && (c.contenedor || c.booking) === ref))
        errs.push(`Ya existe una cita activa para ${cita.placa}/${ref} en la ventana seleccionada.`);
    }
    if (tipo === 'RETIRO' && !cid && !(cita.booking && cita.naviera)) errs.push('Para Pick-up es obligatorio adjuntar release/booking y línea naviera.');
    if (tipo === 'PTI' && !REEFER.includes(cita.tipo_iso)) errs.push(`El contenedor ${ISO6346.formatear(cid)} no está habilitado para esta operación (estado: no es reefer; PTI solo aplica a reefer).`);
    const g = cid ? ctx.gemelo[cid] : undefined;
    if (['RETIRO', 'TRASLADO_MR', 'PTI'].includes(tipo) && cid) {
      if (!g) errs.push(`El contenedor ${ISO6346.formatear(cid)} no se encuentra en el gemelo del patio.`);
      else if (tipo === 'RETIRO' && ESTADO_TXT[g.condicion]) errs.push(`El contenedor ${ISO6346.formatear(cid)} no está habilitado para esta operación (estado: ${ESTADO_TXT[g.condicion]}).`);
    }
    if (tipo === 'INGRESO' && g) errs.push(`El contenedor ${ISO6346.formatear(cid)} ya figura dentro del patio (${g.posicion}).`);
    return [errs.length === 0, errs];
  }
  function conflictos(porId, plan, meta = 40) {
    const out = [], vistos = [];
    for (const p of plan) {
      const c = porId[p.cita];
      if (p.estado !== 'PLANIFICADA') { out.push({ cita: c.id, tipo: 'NO_ATENDIDA', detalle: 'El motor no encuentra contenedor o ubicación para esta cita.' }); continue; }
      if (p.fuera_ventana) out.push({ cita: c.id, tipo: 'FUERA_DE_VENTANA', detalle: `Terminaría después de su ventana ${c.ventana}–${c.ventana_fin}.` });
      if (p.ttt !== null && p.ttt > meta) out.push({ cita: c.id, tipo: 'TTT_SOBRE_META', detalle: `El camión estaría ${p.ttt.toFixed(0)} min en el depósito (meta ${meta}).` });
      if (c.prioridad === 'Urgente' && vistos.some(x => porId[x].ventana === c.ventana && porId[x].prioridad !== 'Urgente' && porId[x].hora_llegada > c.hora_llegada))
        out.push({ cita: c.id, tipo: 'URGENTE_POSTERGADA', detalle: 'Cita urgente atendida después de citas normales que llegaron más tarde en su misma ventana.' });
      vistos.push(c.id);
    }
    return out;
  }
  return { validar, conflictos };
})();
if (typeof module !== 'undefined') module.exports = Citas;
