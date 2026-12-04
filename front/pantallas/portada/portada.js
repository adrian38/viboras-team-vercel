document.addEventListener('DOMContentLoaded', async () => {
  const usuario = await window.vtMe;
  document.getElementById('adminEnlace').hidden = usuario?.role !== 'admin';
});
