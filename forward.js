// The bare address opens the library. The inn stays reachable from the library's
// brand link, which arrives with ?_inn=1 (see app/navigation.js).
(() => {
  const page = new URL(location.href);
  if (page.searchParams.get('_inn') === '1') return;
  location.replace(new URL('./app/' + page.search + page.hash, page));
})();
