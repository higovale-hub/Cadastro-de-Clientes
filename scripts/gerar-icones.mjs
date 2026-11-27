// Gera os ícones PNG do PWA (192 e 512) a partir de public/favicon.svg,
// garantindo 100% de fidelidade visual entre favicon e ícones instalados.
// Rode: node scripts/gerar-icones.mjs
import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const publicDir = join(dir, '..', 'public')

const svg = await readFile(join(publicDir, 'favicon.svg'))

async function gerar(tamanho, nome) {
  const buffer = await sharp(svg).resize(tamanho, tamanho).png().toBuffer()
  await writeFile(join(publicDir, nome), buffer)
  console.log(`✓ ${nome} (${tamanho}x${tamanho})`)
}

await gerar(192, 'icon-192.png')
await gerar(512, 'icon-512.png')
console.log('Ícones gerados em public/.')
