const CACHE_NAME = 'conti-note-v1';

// 필수 코어 파일 (모두 성공해야 설치 완료)
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// 선택 파일 (없어도 설치가 실패하지 않음)
const OPTIONAL_ASSETS = [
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

  // 실시간 동기화 시그널링 서버(PeerJS 등)는 캐시하지 않고 바로 네트워크 통과
  if (url.hostname.includes('peerjs.com') || url.pathname.includes('/peerjs')) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableExternal = CACHEABLE_EXTERNAL_HOSTS.some((host) =>
    url.hostname.includes(host)
  );

  if (!isSameOrigin && !isCacheableExternal) return;

  // 캐시 우선(Cache-First) 전략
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
          if (event.request.mode === 'navigate' || isSameOrigin) {
            return caches.match('./index.html');
          }
        });
    })
  );
});