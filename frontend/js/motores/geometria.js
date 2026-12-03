// Geometría del layout v2 (calles paralelas al largo de los contenedores).
// Convención:
//   X = a lo largo de la calle. FILA = posición de la ruma (bahía) a lo largo de la calle.
//   Z = fondo desde la calle.   COLUMNA = profundidad (A = la más cercana al lado «FRENTE», de menor z).
//   Y = altura. El eje largo del contenedor va en X, así que la grúa ve y toma el COSTADO desde la calle.
const Geometria = {
  ALTO: { '22G1': 2.59, '42G1': 2.59, '45G1': 2.90, '45R1': 2.90 },
  pasoFila: b => b.largo_slot + b.sep_filas,
  pasoCol: b => b.ancho_slot + b.sep_columnas,
  dims: b => ({ dx: b.largo_slot, dz: b.ancho_slot }),
  extension(b) { return { x0: b.x0, z0: b.z0, w: b.filas * this.pasoFila(b) - b.sep_filas, d: b.columnas.length * this.pasoCol(b) - b.sep_columnas }; },
  centroRuma(b, fila, columna) {
    const c = b.columnas.indexOf(columna);
    return { x: b.x0 + (fila - 1) * this.pasoFila(b) + b.largo_slot / 2, z: b.z0 + c * this.pasoCol(b) + b.ancho_slot / 2 };
  },
  posicion(b, fila, columna, nivel, tipo = '42G1') {
    const c = this.centroRuma(b, fila, columna), h = 2.9;
    return { x: c.x, y: (nivel - 1) * h + (this.ALTO[tipo] || 2.59) / 2, z: c.z };
  },
  lados: b => b.acceso || ['FRENTE', 'FONDO']
};
if (typeof module !== 'undefined') module.exports = Geometria;
