// Packs index.html + game.js (+ font, icon) into one HTML file.
// usage: node pack.js artifact|site out.html
const fs = require('fs'), path = require('path'), [mode, out] = process.argv.slice(2);
const HERE = __dirname, TEMPLATE = path.join(HERE, 'index.template.html'), JS = path.join(HERE, 'game.js');
const FONT = path.join(HERE, '../../../assets/fonts/baloo2.woff2'), ICON = path.join(HERE, '../icon.svg');
let html = fs.readFileSync(TEMPLATE, 'utf8');
let js = fs.readFileSync(JS, 'utf8').trim();
if (/<\/script|<!--|<script/i.test(js)) js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').replace(/<script/gi, '<\\script');
const icon = fs.readFileSync(ICON, 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error('missing ' + a); html = html.split(a).join(b); };
if (mode === 'artifact') {
  const font = fs.readFileSync(FONT).toString('base64');
  swap('url(baloo2.woff2)', `url(data:font/woff2;base64,${font})`);
  swap('<link rel="icon" href="icon.svg">', `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}">`);
  swap('<!--OFFLINE-->', '');
  swap('<!--PLAYTIME-->', '<script>\n' + fs.readFileSync(path.join(HERE, '../../../assets/playtime.js'), 'utf8').replace(/<\/script/gi, '<\\/script') + '\n</script>');
} else {
  html = html.replace(/<!--FONTS-->[\s\S]*?<!--\/FONTS-->/, '<link rel="stylesheet" href="../../assets/fonts/fonts.css">');
  swap('<!--OFFLINE-->', '<script src="../../assets/offline.js"></script>');
  swap('<!--PLAYTIME-->', '<script src="../../assets/playtime.js"></script>');
}
swap('<script type="module" src="game.js"></script>', '<script type="module">\n' + js + '\n</script>');
fs.writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + ' KB');
