// Tries to reach the other host from the page, once with fetch and once with an image.
// The ?tag= value goes into the path, so a test can tell which request reached the other server.
const tag = new URLSearchParams(location.search).get('tag') ?? 'none';
const other = '{{OTHER_ORIGIN}}';

function show(id, text) {
  document.getElementById(id).textContent = text;
}

fetch(`${other}/data/${tag}.json`)
  .then((response) => show('fetch-result', response.ok ? 'reached' : 'error'))
  .catch(() => show('fetch-result', 'blocked'));

const image = new Image();
image.onload = () => show('image-result', 'reached');
image.onerror = () => show('image-result', 'blocked');
image.src = `${other}/img/${tag}.png`;
