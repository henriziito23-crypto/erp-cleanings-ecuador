// =====================================================================
// ARCHIVO: sw.js (En la raíz del proyecto)
// Service Worker exclusivo para que el Módulo de Registro cargue sin señal
// =====================================================================
const CACHE_NAME = 'cleanings-registro-offline-v2';

// Solo guardamos en caché lo estrictamente necesario para registro.html y el paso por index
const ASSETS_REGISTRO = [
  './',
  './index.html',
  './modulo-trazabilidad/views/registro.html',
  './modulo-trazabilidad/css/estilos-pantalla.css',
  './modulo-trazabilidad/js/registro.ctrl.js',
  './core/panel.ctrl.js',
  './core/router.js',
  './core/supabaseClient.js',
  './core/offlineSync.js',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
];

// 1. Instalación: guarda en el teléfono los archivos de registro
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_REGISTRO);
    })
  );
  self.skipWaiting();
});

// 2. Activación: limpia cachés viejos si actualizas versión
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

const CACHE_NAME = 'cleanings-registro-offline-v2';

// ... (deja ASSETS_REGISTRO, install y activate igual) ...

// 3. Estrategia Network-First con Timeout de 3s (evita cuelgues por señal débil)
self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('supabase.co') || event.request.method !== 'GET') {
    return;
  }

  const fetchConTimeout = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SW Timeout')), 3000);
    fetch(event.request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });

  event.respondWith(
    fetchConTimeout.catch(async () => {
      const cached = await caches.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      return fetch(event.request);
    })
  );
});