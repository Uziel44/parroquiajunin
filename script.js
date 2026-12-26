(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  /* ---------- Scroll suave ---------- */
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lenis = !reducido && window.Lenis
    ? new window.Lenis({ duration: 1.1, easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)), autoRaf: true })
    : null;

  /* ---------- Menú móvil: resorte interrumpible y arrastrable ---------- */
  const drawer = $('#mobileDrawer');
  const backdrop = $('#menuBackdrop');
  const toggle = $('#menuToggle');
  const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

  let abierto = false;
  let x = 0;          // posición en pantalla: 0 = abierto, ancho = cerrado
  let v = 0;          // velocidad en px/s
  let meta = 0;
  let frame = 0;

  const ancho = () => drawer.offsetWidth;

  function pintar() {
    const progreso = Math.min(1, Math.max(0, 1 - x / ancho()));
    if (sinMovimiento.matches) {
      drawer.style.transform = 'none';
      drawer.style.opacity = progreso;
    } else {
      drawer.style.transform = `translate3d(${x}px,0,0)`;
      drawer.style.opacity = '';
    }
    backdrop.style.opacity = progreso;
  }

  function detener() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function terminar() {
    x = meta;
    v = 0;
    pintar();
    if (!abierto) drawer.classList.remove('is-visible');
  }

  // Parte siempre del valor actual y conserva la velocidad.
  function resorte(destino, amortiguacion) {
    detener();
    meta = destino;
    if (sinMovimiento.matches) return terminar();
    const respuesta = 0.3;
    const rigidez = (2 * Math.PI / respuesta) ** 2;
    const friccion = 4 * Math.PI * amortiguacion / respuesta;
    let antes = performance.now();

    const paso = ahora => {
      let dt = Math.min(0.064, Math.max(0, (ahora - antes) / 1000));
      antes = ahora;
      while (dt > 0) {
        const h = Math.min(dt, 1 / 240);
        v += (-rigidez * (x - meta) - friccion * v) * h;
        x += v * h;
        dt -= h;
      }
      if (Math.abs(x - meta) < 0.5 && Math.abs(v) < 10) return terminar();
      pintar();
      frame = requestAnimationFrame(paso);
    };
    frame = requestAnimationFrame(paso);
  }

  function setMenu(open, amortiguacion = 1) {
    if (open && !drawer.classList.contains('is-visible')) {
      drawer.classList.add('is-visible');
      x = ancho();
      v = 0;
      pintar();
    }
    abierto = open;
    drawer.classList.toggle('is-open', open);
    backdrop.classList.toggle('is-open', open);
    drawer.inert = !open;
    toggle.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (lenis) lenis[open ? 'stop' : 'start']();
    (open ? $('#menuClose') : toggle).focus({ preventScroll: true });
    resorte(open ? 0 : ancho(), amortiguacion);
  }

  toggle.addEventListener('click', () => setMenu(true));
  $('#menuClose').addEventListener('click', () => setMenu(false));
  backdrop.addEventListener('click', () => setMenu(false));
  $$('a', drawer).forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && abierto) setMenu(false);
  });

  /* Arrastre: sigue al dedo 1:1 y al soltar proyecta el impulso */
  let gesto = null;
  let huboArrastre = false;

  drawer.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    huboArrastre = false;
    const enMovimiento = frame !== 0;
    detener(); // se puede agarrar en pleno vuelo
    gesto = {
      id: e.pointerId, x0: e.clientX, y0: e.clientY, origen: x,
      activo: enMovimiento, historia: [{ x: e.clientX, t: e.timeStamp }]
    };
  });

  drawer.addEventListener('pointermove', e => {
    if (!gesto || e.pointerId !== gesto.id) return;
    const dx = e.clientX - gesto.x0;
    const dy = e.clientY - gesto.y0;
    if (!gesto.activo) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { gesto = null; return; }
      if (Math.abs(dx) < 10) return;
      gesto.activo = true;
      gesto.x0 = e.clientX;
    }
    if (!drawer.hasPointerCapture(e.pointerId)) drawer.setPointerCapture(e.pointerId);
    huboArrastre = true;
    let pos = gesto.origen + e.clientX - gesto.x0;
    if (pos < 0) { // resistencia elástica más allá del borde
      const w = ancho();
      pos = -(-pos * w * 0.55) / (w + 0.55 * -pos);
    }
    x = pos;
    gesto.historia.push({ x: e.clientX, t: e.timeStamp });
    if (gesto.historia.length > 5) gesto.historia.shift();
    pintar();
  });

  function soltar(e) {
    if (!gesto || e.pointerId !== gesto.id) return;
    const primero = gesto.historia[0];
    const ultimo = gesto.historia[gesto.historia.length - 1];
    const quieto = e.timeStamp - ultimo.t > 80;
    const velocidad = quieto || ultimo.t === primero.t ? 0 : (ultimo.x - primero.x) / (ultimo.t - primero.t) * 1000;
    const arrastro = gesto.activo;
    gesto = null;
    if (!arrastro) return;
    v = velocidad;
    const proyeccion = x + (velocidad / 1000) * 0.99 / (1 - 0.99);
    const abrir = proyeccion < ancho() / 2;
    if (abrir === abierto) resorte(abrir ? 0 : ancho(), 0.8);
    else setMenu(abrir, 0.8);
  }
  drawer.addEventListener('pointerup', soltar);
  drawer.addEventListener('pointercancel', soltar);
  drawer.addEventListener('dragstart', e => e.preventDefault());
  drawer.addEventListener('click', e => {
    if (huboArrastre) { e.preventDefault(); e.stopPropagation(); huboArrastre = false; }
  }, true);

  /* Borde de la barra solo cuando hay contenido por debajo */
  const header = $('.site-header');
  const marcarScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 4);
  addEventListener('scroll', marcarScroll, { passive: true });
  marcarScroll();

  /* Activa :active al tocar en iOS */
  document.addEventListener('touchstart', () => {}, { passive: true });

  /* ---------- Sección activa en el menú ---------- */
  const links = $$('.nav__list > .nav__item > a.nav__link');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const match = links.find(a => a.hash === '#' + entry.target.id);
      if (!match) return;
      links.forEach(a => a.classList.toggle('is-active', a === match));
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  $$('main section[id]').forEach(s => observer.observe(s));

  /* ---------- Mapa ---------- */
  const mapEl = $('#home-map');
  if (window.L) {
    const pos = [Number(mapEl.dataset.lat), Number(mapEl.dataset.lng)];
    const map = L.map(mapEl, { scrollWheelZoom: false }).setView(pos, 16);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Teselas &copy; Esri',
      maxZoom: 19
    }).addTo(map);
    const icon = L.divIcon({ className: 'pq-pin pq-pin--lg', iconSize: [16, 16] });
    L.marker(pos, { icon, title: 'Parroquia Ntra. Sra. del Rosario' })
      .addTo(map)
      .bindTooltip('Parroquia del Rosario', { permanent: true, direction: 'right', offset: [18, 0], className: 'map-tooltip' });
  } else {
    mapEl.innerHTML = '<p class="mapa-fallback">No se pudo cargar el mapa. Estamos en Sarmiento 47, Junín.</p>';
  }

  /* ---------- Guía parroquial ---------- */
  const IG = 'https://www.instagram.com/';
  const WA = 'https://wa.me/5492634214211';
  const datos = [
    { tipo: 'horario', nombre: 'Santa Misa', meta: 'Martes a sábado 20 h', url: '#informacion' },
    { tipo: 'horario', nombre: 'Santa Misa del domingo', meta: '11:15 y 20 h', url: '#informacion' },
    { tipo: 'horario', nombre: 'Confesiones', meta: 'Miércoles 18 a 20 h · Jueves 10 a 12 h', url: '#informacion' },
    { tipo: 'horario', nombre: 'Secretaría parroquial', meta: 'Martes a sábado 9 a 12:30 h', url: '#informacion' },
    { tipo: 'grupo', nombre: 'Grupo Juvenil Carlo Acutis', meta: 'Jóvenes', url: IG + 'jovenes_junin/' },
    { tipo: 'grupo', nombre: 'PCC Junín', meta: 'Catequesis de Confirmación', url: IG + 'pcc.junin.mza/' },
    { tipo: 'grupo', nombre: 'Misión Parroquial', meta: 'Anuncio del Evangelio', url: IG + 'nuestrasradelrosariojunin/' },
    { tipo: 'contacto', nombre: 'WhatsApp', meta: '263 421-4211', url: WA },
    { tipo: 'contacto', nombre: 'Canal de WhatsApp', meta: 'Avisos y novedades', url: 'https://whatsapp.com/channel/0029VajIY8WHLHQU631w5i1N' },
    { tipo: 'contacto', nombre: 'Instagram de la parroquia', meta: '@nuestrasradelrosariojunin', url: IG + 'nuestrasradelrosariojunin/' },
    { tipo: 'contacto', nombre: 'Sede parroquial', meta: 'Sarmiento 47, Junín', url: '#contacto' }
  ];

  const normalizar = t => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const results = $('#guia-results');
  const input = $('#guia-q');
  let tipo = '';

  function crear(tag, clase, texto) {
    const el = document.createElement(tag);
    el.className = clase;
    if (texto) el.textContent = texto;
    return el;
  }

  function render() {
    const q = normalizar(input.value.trim());
    const lista = datos.filter(d =>
      (!tipo || d.tipo === tipo) && normalizar(`${d.nombre} ${d.meta}`).includes(q));

    results.replaceChildren(...lista.map(d => {
      const row = crear('a', 'guia__row');
      row.href = d.url;
      if (d.url.startsWith('http')) { row.target = '_blank'; row.rel = 'noopener'; }
      const body = crear('span', 'guia__row-body');
      body.append(crear('span', 'guia__row-name', d.nombre), crear('span', 'guia__row-meta', d.meta));
      row.append(crear('span', 'guia__row-tipo', d.tipo), body, crear('span', 'guia__row-arrow', '→'));
      return row;
    }));

    if (!lista.length) results.append(crear('p', 'guia__empty', 'Sin resultados. Probá con otra palabra.'));
    $('#guia-count').textContent = `${lista.length} de ${datos.length}`;
  }

  $('#guia-total').textContent = `${datos.length} entradas`;
  input.addEventListener('input', render);
  $('#guia-form').addEventListener('submit', e => { e.preventDefault(); render(); });
  $$('.guia__chip').forEach(chip => chip.addEventListener('click', () => {
    tipo = chip.dataset.tipo;
    $$('.guia__chip').forEach(c => c.classList.toggle('active', c === chip));
    render();
  }));
  render();

  /* ---------- Enlaces internos con desplazamiento suave ---------- */
  $$('a[href^="#"]').forEach(link => link.addEventListener('click', e => {
    const id = link.getAttribute('href').slice(1);
    const destino = id && document.getElementById(id);
    if (!destino || !lenis || link.classList.contains('skip-link')) return;
    e.preventDefault();
    lenis.start();
    lenis.scrollTo(destino.getBoundingClientRect().top + scrollY - $('.site-header').offsetHeight, { duration: 1.2 });
    history.pushState(null, '', '#' + id);
  }));

  /* ---------- Barra de progreso y volver arriba ---------- */
  const barra = $('.scroll-progress');
  const subir = $('.scroll-top');
  function alDesplazar() {
    const max = document.documentElement.scrollHeight - innerHeight;
    barra.style.transform = `scaleX(${max > 0 ? Math.min(scrollY / max, 1) : 0})`;
    subir.classList.toggle('is-visible', scrollY > innerHeight * 0.75);
  }
  addEventListener('scroll', alDesplazar, { passive: true });
  addEventListener('resize', alDesplazar);
  alDesplazar();
  subir.addEventListener('click', () => {
    if (lenis) lenis.scrollTo(0, { duration: 1.4 });
    else scrollTo({ top: 0 });
  });

  /* ---------- Animaciones de entrada ---------- */
  if (!reducido && 'animate' in Element.prototype) {
    const desde = {
      up: 'translateY(48px)', left: 'translateX(-56px)', right: 'translateX(56px)', hero: 'translateY(36px)'
    };
    const entrar = (el, tipo, duracion, espera) => {
      const anim = el.animate(
        [{ opacity: 0, transform: desde[tipo] }, { opacity: 1, transform: 'none' }],
        { duration: duracion, delay: espera, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'backwards' });
      el.classList.remove('reveal-pendiente');
      return anim;
    };

    $$('.hero__inner > *').forEach((el, i) => entrar(el, 'hero', 1000, 150 + i * 140));

    const planes = new Map();
    const observar = (el, pasos) => { planes.set(el, pasos); revelar.observe(el); };
    const revelar = new IntersectionObserver(entradas => {
      entradas.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return;
        planes.get(target).forEach(paso => entrar(...paso));
        revelar.unobserve(target);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.01 });

    const sueltos = {
      up: '.section-head, .santuarios__img, .santuarios__ctas',
      left: '.welcome__portrait, .mapa-wrapper, .pironio__img-wrap, .guia__grid > :first-child',
      right: '.welcome__copy, .parroquias__grid > :last-child, .pironio__inner > :last-child, .guia__card'
    };
    Object.entries(sueltos).forEach(([tipo, selector]) => $$(selector).forEach(el => {
      el.classList.add('reveal-pendiente');
      observar(el, [[el, tipo, 900, 0]]);
    }));

    $$('.tiles, .com-grid, .pastoral-grid').forEach(grupo => {
      const hijos = [...grupo.children];
      hijos.forEach(h => h.classList.add('reveal-pendiente'));
      observar(grupo, hijos.map((h, i) => [h, 'up', 800, i * 120]));
    });
  }

  $('#anio').textContent = new Date().getFullYear();
})();
