// ISO 6346 – validación de código de contenedor y dígito de control (misma lógica que iso6346.py)
const ISO6346 = (() => {
  const V = {}; let v = 10;
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (v % 11 === 0) v++; V[c] = v++; }
  const norm = s => (s || '').replace(/[\s-]/g, '').toUpperCase();
  const digito = b => { b = norm(b); let t = 0; for (let i = 0; i < 10; i++) { const ch = b[i]; t += (isNaN(+ch) ? V[ch] : +ch) * 2 ** i; } return (t % 11) % 10; };
  const valido = s => { const c = norm(s); return /^[A-Z]{3}[UJZ]\d{7}$/.test(c) && digito(c.slice(0, 10)) === +c[10]; };
  const formatear = s => { const c = norm(s); return c.length === 11 ? `${c.slice(0, 4)} ${c.slice(4, 10)} ${c[10]}` : c; };
  return { norm, digito, valido, formatear };
})();
if (typeof module !== 'undefined') module.exports = ISO6346;
