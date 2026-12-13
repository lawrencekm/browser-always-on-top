const error = new URLSearchParams(location.search).get('error');
if (error) {
  const el = document.getElementById('error');
  el.textContent = `Browser said: ${error}`;
  el.hidden = false;
}
