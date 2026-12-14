// Save-by-address: /=https://example.com/page and /app/=https://example.com/page
// are not real files, so the host serves 404.html. Hand everything after the
// "=" to the library, which saves it.
(() => {
  const {pathname, search, hash} = location;
  const prefix = /^\/(?:app\/)?=/.exec(pathname);
  if (!prefix) return;
  // Some servers and proxies collapse the "//" after the scheme.
  const target = (pathname.slice(prefix[0].length) + search + hash).replace(/^(https?:)\/+/i, '$1//');
  if (!target) { location.replace('/app/'); return; }
  location.replace('/app/#save=' + encodeURIComponent(target));
})();
