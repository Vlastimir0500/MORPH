import {useState} from 'react'
import {resources, runLink} from './data'

const digest = '80b9ca6f67562a7149d9a62934955d684361ec486a490467eb855e8086d6f1b6'
const filename = 'tt_um_rattandeep_morph_v2.gds'

export default function OriginalGds() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function download() {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      const response = await fetch(resources + 'morph-m6.gds.gz')
      if (!response.ok) throw new Error('GDS download failed')
      const raw = await response.blob()
      const magic = new Uint8Array(await raw.slice(0, 2).arrayBuffer())
      // Some servers apply Content-Encoding: gzip. Browsers already decode that response.
      const gds = magic[0] === 0x1f && magic[1] === 0x8b ?
        await new Response(raw.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : raw
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await gds.arrayBuffer()))
      if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== digest) throw new Error('GDS checksum failed')
      const url = URL.createObjectURL(gds)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return <span><button type="button" disabled={busy} onClick={download}>{busy ? 'Preparing GDS…' : 'Download original GDS'}</button>
    {error && <span role="status"> Local download unavailable. <a href={runLink + '/artifacts/14493101485'}>Open the CI archive</a>.</span>}</span>
}
