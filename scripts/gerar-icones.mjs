// Gera os ícones PNG do PWA (any, maskable full-bleed e apple-touch-icon)
// a partir do novo logo oficial verde-esmeralda.
// Rode: node scripts/gerar-icones.mjs
import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const publicDir = join(dir, '..', 'public')

// Versão padrão (squircle com bordas chanfradas) usada em favicon e ícones "any".
const svgPadrao = await readFile(join(publicDir, 'favicon.svg'))

// Versão "maskable" full-bleed (fundo quadrado 100% preenchido sem cantos
// transparentes + emblema contido na zona segura central de 80%), evitando
// bordas pretas em launchers Android/Samsung e no splash screen.
const svgMaskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bgGrad" x1="10%" y1="92%" x2="90%" y2="8%">
      <stop offset="0%" stop-color="#04392b"/>
      <stop offset="48%" stop-color="#047857"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
    <linearGradient id="glassSheen" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.02"/>
    </linearGradient>
    <filter id="markShadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#022c22" flood-opacity="0.34"/>
    </filter>
  </defs>

  <!-- Fundo 100% preenchido (full-bleed) para recorte adaptativo sem bordas pretas -->
  <rect width="512" height="512" fill="url(#bgGrad)"/>
  <path d="M 0 0 H 512 V 230 Q 256 286 0 230 Z" fill="url(#glassSheen)"/>

  <!-- Emblema escalado dentro da zona segura central (80%) -->
  <g transform="translate(51.2 51.2) scale(0.8)" filter="url(#markShadow)">
    <circle cx="204" cy="196" r="46" fill="#ffffff"/>
    <path
      d="M 142 342 A 62 62 0 0 1 258 310 L 270 330 L 380 192"
      fill="none"
      stroke="#ffffff"
      stroke-width="46"
      stroke-linecap="butt"
      stroke-linejoin="miter"
      stroke-miterlimit="10"
    />
  </g>
</svg>`

async function gerar(svgBuffer, tamanho, nome) {
  const buffer = await sharp(svgBuffer).resize(tamanho, tamanho).png().toBuffer()
  await writeFile(join(publicDir, nome), buffer)
  console.log(`✓ ${nome} (${tamanho}x${tamanho})`)
}

// Versionados (-v2) para forçar atualização imediata do manifest / WebAPK no Android.
await gerar(svgPadrao, 192, 'icon-192-v2.png')
await gerar(svgPadrao, 512, 'icon-512-v2.png')
await gerar(Buffer.from(svgMaskable), 512, 'icon-512-maskable-v2.png')
await gerar(Buffer.from(svgMaskable), 180, 'apple-touch-icon-v2.png')

// Mantém nomes legados sincronizados para eventuais referências em cache.
await gerar(svgPadrao, 192, 'icon-192.png')
await gerar(svgPadrao, 512, 'icon-512.png')

console.log('Todos os ícones PWA gerados em public/.')
