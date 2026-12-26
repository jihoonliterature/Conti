const CACHE_NAME = 'conti-note-v2.5';

// index.html만 필수 캐시로 지정 (다른 파일이 없어도 설치 실패 방지)
const CORE_ASSETS = [
  './',
  './index.html'
];

// 있으면 캐시하고 없어도 무시할 선택 파일
const OPTIONAL_ASSETS = [
  './manifest.json',
  './icon.png'
];

// 캐시 우선(Cache-First)으로 저장할 외부 정적 리소스 호스트
const CACHEABLE_EXTERNAL_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'esm.sh'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS);
      await Promise.allSettled(
        OPTIONAL_ASSETS.map((asset) => cache.add(asset).catch(() => {}))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 실시간 동기화 시그널링 요청은 캐시 제외
  if (url.hostname.includes('peerjs.com') || url.pathname.includes('/peerjs')) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableExternal = CACHEABLE_EXTERNAL_HOSTS.some((host) =>
    url.hostname.includes(host)
  );

  if (!isSameOrigin && !isCacheableExternal) return;

  // 1. 페이지 진입(navigate) 요청: 캐시된 index.html을 최우선 반환
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return caches.match('./index.html').then((fallbackHtml) => {
          if (fallbackHtml) return fallbackHtml;
          return fetch(event.request).then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
              return response;
            }
            return caches.match('./') || response;
          });
        });
      })
    );
    return;
  }

  // 2. 폰트·스크립트 등 정적 리소스: 캐시 우선(Cache-First)
  event.respondWith(
    caches.match(event.request, { ignoreSearch: isSameOrigin }).then((cached) => {
      if (cached) return cached;

      return fetch(event.request)
        .then((response) => {
          if (response && (response.status === 200 || response.type === 'opaque')) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return response;
        })
        .catch(() => {
          if (isSameOrigin) {
            return caches.match('./index.html');
          }
        });
    })
  );
});
