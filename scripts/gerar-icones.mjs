// Gera os ícones PNG do PWA (192 e 512) a partir de um SVG, para que o
// celular ofereça a instalação com ícone. Rode: node scripts/gerar-icones.mjs
import sharp from 'sharp'
import { writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const publicDir = join(dir, '..', 'public')

// Ícone: fundo verde esmeralda arredondado com gradiente + silhueta (igual ao favicon).
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#065f46"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="128" fill="url(#bg)"/>
  <circle cx="256" cy="192" r="84" fill="#fff"/>
  <path d="M104 424c0-84 68-136 152-136s152 52 152 136z" fill="#fff"/>
</svg>`

async function gerar(tamanho, nome) {
  const buffer = await sharp(Buffer.from(svg)).resize(tamanho, tamanho).png().toBuffer()
  await writeFile(join(publicDir, nome), buffer)
  console.log(`✓ ${nome} (${tamanho}x${tamanho})`)
}

await gerar(192, 'icon-192.png')
await gerar(512, 'icon-512.png')
console.log('Ícones gerados em public/.')
