// Nomenclatura DERCAS: BLOQUE+FILA+COLUMNA.NIVEL  (PA02C.2)
const Nomenclatura = {
  parsear(codigo) {
    const m = /^([A-Z]{2})(\d{2})([A-Z])\.(\d)$/.exec((codigo || '').trim().toUpperCase());
    if (!m) throw new Error(`Código de posición inválido: ${codigo}`);
    return { bloque: m[1], fila: +m[2], columna: m[3], nivel: +m[4], ruma: m[1] + m[2] + m[3] };
  },
  formatear(b, f, c, n) { return `${b}${String(f).padStart(2, '0')}${c}` + (n ? `.${n}` : ''); }
};
if (typeof module !== 'undefined') module.exports = Nomenclatura;
