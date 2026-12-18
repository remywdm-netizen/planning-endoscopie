// Construit devis-autonome.html : devis.html avec ses scripts intégrés,
// pour l'ouvrir sur un poste sans internet (double-clic sur le fichier).
// Lancer : node tools/build-devis.js
const fs = require('fs');
const path = require('path');
const racine = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(racine, 'devis.html'), 'utf8');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const js = fs.readFileSync(path.join(racine, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script>/* ${src} */\n${js}\n</script>`;
});
fs.writeFileSync(path.join(racine, 'devis-autonome.html'), html);
console.log('devis-autonome.html :', Math.round(html.length / 1024), 'Ko');
