// Arranque: estado guardado (o inicial) → motor de operación → interfaz → reloj de simulación
cargar(); OP.init(); UI.iniciar();
(function bucle(t) { try { OP.tick(t); } catch (e) { console.error(e); } requestAnimationFrame(bucle); })(performance.now());
