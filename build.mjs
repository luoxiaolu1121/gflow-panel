import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const templatePath = path.join(__dirname, 'src', 'template.html');
const entryPath = path.join(__dirname, 'src', 'app.ts');
const distDir = path.join(__dirname, 'dist');
const outHtmlPath = path.join(distDir, 'app.html');

const result = await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  write: false,
  platform: 'browser',
});

const jsCode = result.outputFiles[0].text.replaceAll('</script>', '<\\/script>');
// Fail fast if bundled JavaScript has any syntax error.
new vm.Script(jsCode, { filename: 'dist/app.bundle.js' });

const template = readFileSync(templatePath, 'utf8');
const marker = '<!--__APP_SCRIPT__-->';
if (!template.includes(marker)) {
  throw new Error(`Missing placeholder ${marker} in ${templatePath}`);
}
// Use a function replacer so `$&`, `$'`, `$$`, etc. in minified JS are never interpreted.
const html = template.replace(marker, () => `<script>${jsCode}</script>`);
if (!html.includes(jsCode)) {
  throw new Error('Injected script validation failed: output HTML does not match bundled JS');
}

mkdirSync(distDir, { recursive: true });
writeFileSync(outHtmlPath, html, 'utf8');

const bytes = Buffer.byteLength(html, 'utf8');
console.log(`Built ${outHtmlPath} (${(bytes / 1024).toFixed(1)} KB)`);
