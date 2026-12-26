// Never run inside another site's frame: a hidden frame could trick someone into tapping here.
if (window.top !== window.self) {
  document.documentElement.style.display = 'none';
  window.stop();
}
