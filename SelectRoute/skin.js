function skin(){document.documentElement.dataset.theme=localStorage.getItem('dp.theme')||'onyx'}
skin()
window.addEventListener('storage',skin)