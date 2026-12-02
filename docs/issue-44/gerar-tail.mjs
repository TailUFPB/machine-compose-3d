// Render vetorial/Canvas e codificação GIF. Requer Playwright do frontend e Python/Pillow.
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const dir=path.dirname(fileURLToPath(import.meta.url)), root=path.resolve(dir,'../..');
const require=createRequire(path.join(root,'frontend/package.json'));
const {chromium}=require('@playwright/test');
const destino=path.join(root,'frontend/public/tela-gabinete');
const logo=await readFile(path.join(destino,'tail-logo.png'));
const html=(await readFile(path.join(dir,'tail-animacao.html'),'utf8')).replace('../../frontend/public/tela-gabinete/tail-logo.png',`data:image/png;base64,${logo.toString('base64')}`);
const frames=await mkdtemp(path.join(tmpdir(),'tail-animation-'));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();await page.setContent(html);await page.evaluate(()=>window.tailReady);
  await page.evaluate(()=>cancelAnimationFrame(window.tailRaf));
  for(let i=0;i<80;i++){
    const png=await page.evaluate((t)=>{window.renderTail(t);return document.querySelector('canvas').toDataURL('image/png').split(',')[1]},i*.08);
    await writeFile(path.join(frames,`${String(i).padStart(3,'0')}.png`),Buffer.from(png,'base64'));
  }
  const resultado=spawnSync('python3',['-c',`
from PIL import Image
from pathlib import Path
import sys
p=Path(sys.argv[1]);out=Path(sys.argv[2])
frames=[Image.open(f).convert('RGB') for f in sorted(p.glob('*.png'))]
# Paleta única entre quadros evita cintilação na quantização do gradiente.
strip=Image.new('RGB',(640,360*8))
for i in range(8):strip.paste(frames[i*10],(0,360*i))
palette=strip.quantize(colors=192,method=Image.Quantize.MEDIANCUT)
frames=[f.quantize(palette=palette,dither=Image.Dither.NONE) for f in frames]
frames[0].save(out/'tail-flutuante.gif',save_all=True,append_images=frames[1:],duration=80,loop=0,disposal=2,optimize=False)
Image.open(p/'000.png').save(out/'tail-miniatura.png')
`,frames,destino],{encoding:'utf8'});
  if(resultado.status!==0)throw new Error(resultado.stderr);
  console.log('GIF TAIL: 640 × 360, 80 quadros, 6,4 s em loop.');
} finally {await browser.close();await rm(frames,{recursive:true,force:true})}
