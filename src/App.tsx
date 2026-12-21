import { useEffect, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Stack as Layers, TextT as Type } from '@phosphor-icons/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Canvas } from './editor/Canvas'
import { FontBrowser } from './editor/FontBrowser'
import { Inspector } from './editor/Inspector'
import { LayersPanel } from './editor/LayersPanel'
import { dropMedia, isMediaFile } from './editor/media'
import { useShortcuts } from './editor/shortcuts'
import { Timeline } from './editor/Timeline'
import { TopBar } from './editor/TopBar'
import { Vinyl } from './editor/Vinyl'

// Minimal tabs: no track, border or focus ring; the active tab is just a soft fill.
const tabCls = "border-0! shadow-none! ring-0! outline-none! data-active:bg-accent! data-active:text-foreground"

export default function App() {
  const [tab, setTab] = useState('fonts')
  const [over, setOver] = useState(false)
  useShortcuts()
  useEffect(() => {
    const open = () => setTab('fonts')
    window.addEventListener('open-fonts', open)
    return () => window.removeEventListener('open-fonts', open)
  }, [])

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground select-none">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <Tabs value={tab} onValueChange={setTab} className="w-72 shrink-0 gap-0 border-r">
            <div className="border-b p-2">
              <TabsList className="w-full gap-1 bg-transparent p-0">
                <TabsTrigger value="fonts" aria-label="Fonts" title="Fonts" className={tabCls}><Type /></TabsTrigger>
                <TabsTrigger value="layers" aria-label="Layers" title="Layers" className={tabCls}><Layers /></TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="fonts" className="min-h-0 flex-1"><FontBrowser /></TabsContent>
            <TabsContent value="layers" className="min-h-0 flex-1"><LayersPanel /></TabsContent>
          </Tabs>
          {/* Images, GIFs and videos can be dropped anywhere on the canvas or the timeline. */}
          <div
            className={`flex min-w-0 flex-1 flex-col ${over ? 'outline-2 -outline-offset-2 outline-sky-400' : ''}`}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setOver(true)
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
            onDrop={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return
              e.preventDefault()
              setOver(false)
              const files = [...e.dataTransfer.files]
              const skipped = files.filter((f) => !isMediaFile(f)).map((f) => f.name)
              dropMedia(files, e.clientX, e.clientY).then((failed) => {
                const bad = [...skipped, ...failed]
                if (bad.length) window.alert(`Could not add: ${bad.join(', ')}. Only images, SVGs, GIFs and videos this browser can play are supported.`)
              })
            }}
          >
            <div className="relative flex min-h-0 flex-1">
              <Canvas />
              <Vinyl />
            </div>
            <Timeline />
          </div>
          <div className="w-72 shrink-0 border-l"><Inspector /></div>
        </div>
      </div>
    </TooltipProvider>
  )
}
