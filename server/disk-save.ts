import fs from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Plugin } from 'vite'

// Disk autosave for the local dev server. The page keeps its document in browser storage, which a browser can
// throw away; this gives it a second home in a plain folder next to the code:
//
//   projects/autosave.json   the document, rewritten a moment after each edit
//   projects/media/          dropped images, GIFs, videos and SVGs, one file each, plus index.json
//   projects/backups/        the document as it stood before each day's first save, newest KEEP kept
//
// It only exists while the dev server runs; a built copy of the page finds no endpoint and carries on with
// browser storage alone.

const KEEP = 14
const HEADER = 'x-disk-save'

type Index = Record<string, { name: string; type: string; file: string }>

export function diskSave(folder = 'projects'): Plugin {
  return {
    name: 'disk-save',
    apply: 'serve',
    configureServer(server) {
      const root = path.resolve(server.config.root, folder)
      const doc = path.join(root, 'autosave.json')
      const media = path.join(root, 'media')
      const backups = path.join(root, 'backups')
      const indexFile = path.join(media, 'index.json')
      const readIndex = async (): Promise<Index> => JSON.parse(await fs.readFile(indexFile, 'utf8').catch(() => '{}'))
      // index.json is rewritten whole, so writes to it take turns
      let turn: Promise<unknown> = Promise.resolve()
      const queued = <T>(fn: () => Promise<T>) => {
        const next = turn.then(fn, fn)
        turn = next.catch(() => {})
        return next
      }
      const replace = async (file: string, data: string) => {
        // written beside the target and renamed over it, so a crash mid-write never leaves half a file
        await fs.writeFile(`${file}.tmp`, data)
        await fs.rename(`${file}.tmp`, file)
      }
      const body = async (req: IncomingMessage) => {
        const parts: Buffer[] = []
        for await (const c of req) parts.push(c as Buffer)
        return Buffer.concat(parts)
      }

      const handle = async (req: IncomingMessage, res: ServerResponse) => {
        res.setHeader(HEADER, '1')
        const send = (code: number, data: string | Buffer = '', type = 'text/plain') => {
          res.statusCode = code
          res.setHeader('content-type', type)
          res.setHeader('cache-control', 'no-store')
          res.end(data)
        }
        // only the page this server serves may read or write; another site open in the browser may not
        const origin = req.headers.origin
        if (origin && new URL(origin).host !== req.headers.host) return send(403, 'cross-origin')
        const url = new URL(req.url ?? '/', 'http://x')
        const parts = url.pathname.split('/').filter(Boolean)

        if (parts[0] === 'doc' && parts.length === 1) {
          if (req.method === 'GET') {
            const text = await fs.readFile(doc, 'utf8').catch(() => null)
            return text === null ? send(404, 'nothing saved yet') : send(200, text, 'application/json')
          }
          if (req.method === 'PUT') {
            const text = (await body(req)).toString('utf8')
            const d = JSON.parse(text)
            if (!Array.isArray(d.frames) || !Array.isArray(d.layers)) return send(400, 'not a document')
            await fs.mkdir(backups, { recursive: true })
            // before the day's first save, yesterday's last state is set aside
            const today = path.join(backups, `${new Date().toLocaleDateString('sv')}.json`)
            const had = await fs.stat(today).then(() => true, () => false)
            if (!had) await fs.copyFile(doc, today).catch(() => {})
            const old = (await fs.readdir(backups)).filter((f) => f.endsWith('.json')).sort().slice(0, -KEEP)
            await Promise.all(old.map((f) => fs.rm(path.join(backups, f))))
            await replace(doc, text)
            return send(200, 'saved')
          }
        }

        if (parts[0] === 'media') {
          if (parts.length === 1 && req.method === 'GET') return send(200, JSON.stringify(Object.keys(await readIndex())), 'application/json')
          const id = parts[1]
          if (parts.length !== 2 || !/^[\w-]{1,64}$/.test(id)) return send(400, 'bad id')
          if (req.method === 'GET') {
            const entry = (await readIndex())[id]
            const data = entry && (await fs.readFile(path.join(media, entry.file)).catch(() => null))
            return data ? send(200, data, entry.type) : send(404, 'no such file')
          }
          if (req.method === 'PUT') {
            await fs.mkdir(media, { recursive: true })
            const name = decodeURIComponent(String(req.headers['x-name'] ?? 'file'))
            // the file keeps a readable name on disk, with its id in front so two files never collide
            const file = `${id}-${name.replace(/[^\w.@ -]+/g, '_').slice(-80)}`
            await pipeline(req, createWriteStream(path.join(media, file)))
            await queued(async () => {
              const index = await readIndex()
              index[id] = { name, type: String(req.headers['content-type'] ?? 'application/octet-stream'), file }
              await replace(indexFile, JSON.stringify(index, null, 2))
            })
            return send(200, 'saved')
          }
        }
        send(404, 'not found')
      }

      server.middlewares.use('/__disk', (req, res) => {
        handle(req, res).catch((err) => {
          res.statusCode = 500
          res.end(String(err?.message ?? err))
        })
      })
    },
  }
}
