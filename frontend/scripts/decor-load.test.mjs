import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { render } from '@testing-library/react'
import { build } from 'vite'

// Only the production build waits for the stylesheet of a lazy chunk, so only
// there can that stylesheet fail (a release replaced it, the network dropped).
// The decorations are then missing; the interface around them must stay.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let outDir

beforeAll(async () => {
  // Inside node_modules, where vitest runs a file exactly as it was built.
  const cache = path.join(root, 'node_modules', '.cache')
  mkdirSync(cache, { recursive: true })
  outDir = mkdtempSync(path.join(cache, 'decor-load-'))
  await build({
    root,
    logLevel: 'silent',
    publicDir: false,
    build: {
      outDir,
      rollupOptions: {
        input: path.join(root, 'src/decor/index.tsx'),
        preserveEntrySignatures: 'strict',
        output: { entryFileNames: 'entry.mjs', chunkFileNames: '[name].mjs' },
      },
    },
  })
})

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true })
})

it('a decoration stylesheet that cannot be loaded leaves the plain interface', async () => {
  const decor = await import(/* @vite-ignore */ pathToFileURL(path.join(outDir, 'entry.mjs')).href)
  const { container } = render(
    createElement('div', null, createElement('p', null, 'interface'), createElement(decor.StripDecor)),
  )
  const stylesheet = await vi.waitFor(() => {
    const link = document.head.querySelector('link[rel="stylesheet"]')
    expect(link).not.toBeNull()
    return link
  })
  await act(async () => {
    stylesheet.dispatchEvent(new Event('error'))
    await new Promise((settled) => { setTimeout(settled, 100) })
  })

  expect(container.innerHTML).toBe('<div><p>interface</p></div>')
})
