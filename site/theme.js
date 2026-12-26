// Runs before anything is painted: the theme that the reader has chosen must not come after a flash of the other one.
// The button is in app.js.
try {
  const theme = localStorage.getItem('theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch {}
