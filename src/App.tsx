import { useState, useEffect, useCallback, useRef } from 'react'
import { ModelManager } from '@runanywhere/web'
import { VLMWorkerBridge, VideoCapture } from '@runanywhere/web-llamacpp'
import { initSDK, MODEL_ID } from './runanywhere'
import { identifyNature } from './ai'
import type { AppPhase, Identification, IdentifyMode } from './types'

// ─── Helpers ───────────────────────────────────────────────────────────────────

function imgToRgb(file: File): Promise<{ rgbPixels: Uint8Array; width: number; height: number; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = reader.result as string
      const img = new Image()
      img.onload = () => {
        const MAX = 256
        const scale = Math.min(MAX / img.width, MAX / img.height, 1)
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h).data
        const rgb = new Uint8Array(w * h * 3)
        for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
          rgb[j] = data[i]; rgb[j+1] = data[i+1]; rgb[j+2] = data[i+2]
        }
        resolve({ rgbPixels: rgb, width: w, height: h, dataUrl })
      }
      img.onerror = reject
      img.src = dataUrl
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// ─── Tiny primitives ───────────────────────────────────────────────────────────

function Spinner({ size = 20, color = 'var(--leaf)' }: { size?: number; color?: string }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      border: `2px solid rgba(0,0,0,0.1)`,
      borderTopColor: color,
      animation: 'spin 0.75s linear infinite', flexShrink: 0,
    }} />
  )
}

function ConfidenceBadge({ level }: { level: string }) {
  const colors: Record<string, { bg: string; text: string }> = {
    high:   { bg: '#D4EDDA', text: '#1C6A34' },
    medium: { bg: '#FFF3CD', text: '#856404' },
    low:    { bg: '#F8D7DA', text: '#721C24' },
  }
  const key = level.toLowerCase()
  const c = colors[key] ?? colors.medium
  return (
    <span style={{
      padding: '3px 10px', borderRadius: 99, fontSize: 11, fontWeight: 600,
      letterSpacing: '0.04em', textTransform: 'uppercase',
      background: c.bg, color: c.text,
    }}>{level} confidence</span>
  )
}

function ToxicityBadge({ label }: { label: string }) {
  const lower = label.toLowerCase()
  const isSafe = lower.includes('safe')
  const isDanger = lower.includes('toxic to human') || lower === 'toxic'
  const isMild = lower.includes('pet') || lower.includes('mild')
  const bg = isSafe ? '#D4EDDA' : isDanger ? '#F8D7DA' : isMild ? '#FFF3CD' : 'var(--sand)'
  const color = isSafe ? '#1C6A34' : isDanger ? '#721C24' : isMild ? '#856404' : 'var(--text2)'
  const icon = isSafe ? '✓' : isDanger ? '⚠' : isMild ? '⚠' : '?'
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '4px 10px', borderRadius: 99, fontSize: 12, fontWeight: 500,
      background: bg, color,
    }}>{icon} {label}</span>
  )
}

function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <span style={{ fontSize: 15 }}>{icon}</span>
        <p style={{
          fontSize: 11, fontWeight: 600, letterSpacing: '0.07em',
          textTransform: 'uppercase', color: 'var(--text2)',
        }}>{title}</p>
      </div>
      {children}
    </div>
  )
}

// ─── Model Loading ─────────────────────────────────────────────────────────────

function ModelLoadingScreen({ progress }: { progress: number }) {
  return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: 28, padding: '40px 24px', textAlign: 'center',
    }}>
      {/* Animated leaf icon */}
      <div style={{
        width: 80, height: 80, borderRadius: 24,
        background: 'linear-gradient(135deg, var(--leaf) 0%, var(--forest) 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 36, boxShadow: '0 8px 32px rgba(61,122,82,0.35)',
        position: 'relative',
      }}>
        🌿
        <div style={{
          position: 'absolute', inset: -6, borderRadius: 30,
          border: '2px solid var(--leaf-light)',
          animation: 'pulse-ring 2s ease-out infinite',
          opacity: 0.5,
        }} />
      </div>

      <div>
        <h2 style={{
          fontFamily: 'Fraunces, serif', fontSize: 26, fontWeight: 500,
          color: 'var(--forest)', marginBottom: 8,
        }}>Loading Vision AI</h2>
        <p style={{ fontSize: 14, color: 'var(--text2)', maxWidth: 280, lineHeight: 1.6 }}>
          Downloading the vision model to your device. This only happens once — after that it works fully offline.
        </p>
      </div>

      <div style={{ width: '100%', maxWidth: 340 }}>
        <div style={{
          height: 6, borderRadius: 3, background: 'var(--sand)', overflow: 'hidden',
        }}>
          <div style={{
            height: '100%', borderRadius: 3,
            background: 'linear-gradient(90deg, var(--leaf), var(--leaf-light))',
            width: `${Math.max(4, progress)}%`,
            transition: 'width 0.35s ease',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
          <p style={{ fontSize: 12, color: 'var(--text3)' }}>
            {progress < 100 ? `${Math.round(progress)}% downloaded` : 'Initializing…'}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text3)' }}>~500 MB</p>
        </div>
      </div>

      <div style={{
        display: 'flex', gap: 20, fontSize: 12, color: 'var(--text3)',
      }}>
        {['🔒 100% private', '✈️ Works offline', '⚡ No API cost'].map(t => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  )
}

// ─── Home Screen ───────────────────────────────────────────────────────────────

function HomeScreen({ onCapture, onUpload, mode, setMode, history, onOpenHistory }: {
  onCapture: () => void
  onUpload: (file: File) => void
  mode: IdentifyMode
  setMode: (m: IdentifyMode) => void
  history: Identification[]
  onOpenHistory: (id: Identification) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      {/* Hero */}
      <div style={{
        background: 'linear-gradient(160deg, var(--forest) 0%, var(--forest2) 60%, var(--leaf) 100%)',
        padding: '36px 24px 32px',
        textAlign: 'center',
        position: 'relative', overflow: 'hidden',
      }}>
        {/* Decorative leaves */}
        {['10%', '80%', '55%'].map((left, i) => (
          <div key={i} style={{
            position: 'absolute',
            left, top: `${[10, 20, -10][i]}%`,
            fontSize: [48, 36, 56][i],
            opacity: 0.06,
            transform: `rotate(${[15, -20, 5][i]}deg)`,
            userSelect: 'none',
          }}>🌿</div>
        ))}

        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: 52, marginBottom: 10 }}>🔍</div>
          <h1 style={{
            fontFamily: 'Fraunces, serif', fontSize: 30, fontWeight: 500,
            color: '#fff', marginBottom: 8, lineHeight: 1.2,
          }}>
            Identify Any<br />
            <em style={{ fontStyle: 'italic', color: var_mint }}>Plant or Animal</em>
          </h1>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.65)', maxWidth: 280, margin: '0 auto' }}>
            Point your camera at nature and get instant identification, care tips, and fun facts — all offline.
          </p>
        </div>
      </div>

      {/* Mode selector */}
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
        <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--text2)', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>
          What to identify
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          {([
            { id: 'auto',   label: '🌍 Auto detect', desc: 'Any living thing' },
            { id: 'plant',  label: '🌱 Plants',       desc: 'Flowers, trees' },
            { id: 'animal', label: '🦋 Animals',      desc: 'Birds, insects' },
          ] as { id: IdentifyMode; label: string; desc: string }[]).map(opt => (
            <button
              key={opt.id}
              onClick={() => setMode(opt.id)}
              style={{
                flex: 1, padding: '9px 6px', borderRadius: 10, fontSize: 12,
                border: `1.5px solid ${mode === opt.id ? 'var(--leaf)' : 'var(--border2)'}`,
                background: mode === opt.id ? 'rgba(61,122,82,0.1)' : 'var(--paper)',
                color: mode === opt.id ? 'var(--leaf)' : 'var(--text2)',
                fontWeight: mode === opt.id ? 500 : 400,
                transition: 'all 0.15s',
                lineHeight: 1.4,
              }}
            >
              <div>{opt.label}</div>
              <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>{opt.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Actions */}
      <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          onClick={onCapture}
          style={{
            padding: '14px', borderRadius: 14,
            background: 'linear-gradient(135deg, var(--leaf) 0%, var(--forest) 100%)',
            color: '#fff', fontSize: 16, fontWeight: 500,
            boxShadow: '0 6px 20px rgba(61,122,82,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transition: 'transform 0.15s, box-shadow 0.15s',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.transform = 'translateY(-1px)'
            e.currentTarget.style.boxShadow = '0 8px 28px rgba(61,122,82,0.5)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.transform = 'none'
            e.currentTarget.style.boxShadow = '0 6px 20px rgba(61,122,82,0.4)'
          }}
        >📷 Use Camera</button>

        <button
          onClick={() => fileRef.current?.click()}
          style={{
            padding: '13px', borderRadius: 14,
            background: 'var(--paper)', color: 'var(--text)',
            fontSize: 15, fontWeight: 400,
            border: '1.5px solid var(--border2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transition: 'border-color 0.15s',
          }}
          onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--leaf)'}
          onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border2)'}
        >🖼️ Upload Photo</button>
        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) onUpload(e.target.files[0]) }} />
      </div>

      {/* History */}
      {history.length > 0 && (
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 20px' }}>
          <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--text2)', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 10 }}>
            Recent identifications
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {history.slice(0, 5).map(item => (
              <button
                key={item.id}
                onClick={() => onOpenHistory(item)}
                className="fade-up"
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  background: 'var(--paper)', border: '1px solid var(--border)',
                  borderRadius: 12, padding: '10px 12px',
                  textAlign: 'left', transition: 'border-color 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--leaf)'}
                onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
              >
                <img
                  src={item.imageDataUrl}
                  alt={item.name}
                  style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--text)', fontFamily: 'Fraunces, serif' }}>
                    {item.name}
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--text2)', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.scientificName}
                  </p>
                </div>
                <span style={{ fontSize: 11, color: 'var(--text3)', flexShrink: 0 }}>
                  {item.category}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Camera Screen ─────────────────────────────────────────────────────────────

function CameraScreen({ onSnap, onCancel }: {
  onSnap: (file: File) => void
  onCancel: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<VideoCapture | null>(null)
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    const cam = new VideoCapture({ facingMode: 'environment' })
    cameraRef.current = cam
    cam.start().then(() => {
      if (containerRef.current) {
        const el = cam.videoElement
        el.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;'
        containerRef.current.appendChild(el)
      }
      const v = cam.videoElement
      if (v.videoWidth > 0) setReady(true)
      else v.addEventListener('loadedmetadata', () => setReady(true), { once: true })
    }).catch(() => setErr('Camera access denied. Please allow permissions.'))
    return () => cam.stop()
  }, [])

  const snap = useCallback(() => {
    const cam = cameraRef.current
    if (!cam) return
    const frame = cam.captureFrame(512)
    if (!frame) return
    const canvas = document.createElement('canvas')
    canvas.width = frame.width; canvas.height = frame.height
    const ctx = canvas.getContext('2d')!
    const id = ctx.createImageData(frame.width, frame.height)
    for (let i = 0, j = 0; i < frame.rgbPixels.length; i += 3, j += 4) {
      id.data[j] = frame.rgbPixels[i]; id.data[j+1] = frame.rgbPixels[i+1]
      id.data[j+2] = frame.rgbPixels[i+2]; id.data[j+3] = 255
    }
    ctx.putImageData(id, 0, 0)
    canvas.toBlob(blob => {
      if (blob) onSnap(new File([blob], 'snap.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  }, [onSnap])

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#000' }}>
      {err ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, color: '#fff', padding: 24 }}>
          <span style={{ fontSize: 48 }}>🚫</span>
          <p style={{ textAlign: 'center', opacity: 0.8 }}>{err}</p>
          <button onClick={onCancel} style={{ padding: '10px 20px', background: '#333', color: '#fff', borderRadius: 8, fontSize: 14 }}>Go Back</button>
        </div>
      ) : (
        <>
          {/* Viewfinder */}
          <div ref={containerRef} style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
            {/* Scan line */}
            <div style={{
              position: 'absolute', left: '10%', right: '10%', height: 1,
              background: 'linear-gradient(90deg, transparent, var(--leaf-light), transparent)',
              animation: 'scan 2.5s ease-in-out infinite',
              zIndex: 2,
            }} />
            {/* Corner brackets */}
            {[
              { top: '15%', left: '10%', bt: '2px solid var(--leaf-light)', bl: '2px solid var(--leaf-light)', br: 0, bb: 0 },
              { top: '15%', right: '10%', bt: '2px solid var(--leaf-light)', br: '2px solid var(--leaf-light)', bl: 0, bb: 0 },
              { bottom: '20%', left: '10%', bb: '2px solid var(--leaf-light)', bl: '2px solid var(--leaf-light)', br: 0, bt: 0 },
              { bottom: '20%', right: '10%', bb: '2px solid var(--leaf-light)', br: '2px solid var(--leaf-light)', bl: 0, bt: 0 },
            ].map((s, i) => (
              <div key={i} style={{
                position: 'absolute', width: 24, height: 24, zIndex: 3,
                borderTop: (s as any).bt, borderLeft: (s as any).bl,
                borderRight: (s as any).br, borderBottom: (s as any).bb,
                top: (s as any).top, left: (s as any).left,
                right: (s as any).right, bottom: (s as any).bottom,
              }} />
            ))}
            <p style={{
              position: 'absolute', bottom: '22%', left: 0, right: 0,
              textAlign: 'center', color: 'rgba(255,255,255,0.6)', fontSize: 12, zIndex: 3,
            }}>Point at a plant or animal</p>
          </div>

          {/* Controls */}
          <div style={{
            padding: '20px 24px', background: '#111',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <button onClick={onCancel} style={{
              width: 44, height: 44, borderRadius: '50%',
              background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 20,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>✕</button>
            <button
              onClick={snap}
              disabled={!ready}
              style={{
                width: 72, height: 72, borderRadius: '50%',
                background: ready ? '#fff' : '#444',
                border: '4px solid rgba(255,255,255,0.3)',
                boxShadow: ready ? '0 0 0 6px rgba(255,255,255,0.15)' : 'none',
                transition: 'all 0.2s',
              }}
            />
            <div style={{ width: 44 }} />
          </div>
        </>
      )}
    </div>
  )
}

// ─── Analyzing Screen ──────────────────────────────────────────────────────────

function AnalyzingScreen({ imageUrl }: { imageUrl: string }) {
  const [dot, setDot] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setDot(d => (d + 1) % 4), 400)
    return () => clearInterval(t)
  }, [])
  const msgs = ['Analyzing species', 'Checking features', 'Identifying specimen', 'Looking up facts']

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28, padding: 32 }}>
      <div style={{ position: 'relative' }}>
        <img src={imageUrl} alt="" style={{
          width: 200, height: 200, objectFit: 'cover',
          borderRadius: 20, boxShadow: 'var(--shadow-lg)',
          border: '3px solid var(--mint)',
        }} />
        {/* Scanning overlay */}
        <div style={{
          position: 'absolute', inset: 0, borderRadius: 20,
          background: 'linear-gradient(160deg, rgba(61,122,82,0.15), transparent)',
          overflow: 'hidden',
        }}>
          <div style={{
            position: 'absolute', left: 0, right: 0, height: 2,
            background: 'linear-gradient(90deg, transparent, var(--leaf-light), transparent)',
            animation: 'scan 2s ease-in-out infinite',
          }} />
        </div>
        <div style={{
          position: 'absolute', bottom: -16, left: '50%', transform: 'translateX(-50%)',
          background: 'var(--leaf)', borderRadius: 99, padding: '4px 14px',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Spinner size={12} color="#fff" />
          <span style={{ fontSize: 12, color: '#fff', fontWeight: 500 }}>On-device AI</span>
        </div>
      </div>

      <div style={{ textAlign: 'center' }}>
        <h2 style={{ fontFamily: 'Fraunces, serif', fontSize: 22, color: 'var(--forest)', marginBottom: 6 }}>
          {msgs[dot % msgs.length]}{'...'.slice(0, dot % 4)}
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text2)' }}>
          The vision model is running locally on your device
        </p>
      </div>
    </div>
  )
}

// ─── Result Screen ─────────────────────────────────────────────────────────────

function ResultScreen({ result, onBack, onRetry }: {
  result: Identification
  onBack: () => void
  onRetry: () => void
}) {
  const [activeTab, setActiveTab] = useState<'info' | 'care' | 'facts'>('info')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      {/* Hero image + name */}
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <img
          src={result.imageDataUrl}
          alt={result.name}
          style={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }}
        />
        {/* Gradient overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to top, rgba(28,58,42,0.92) 0%, transparent 50%)',
        }} />
        {/* Name block */}
        <div style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}>
          <p style={{ fontSize: 11, color: 'var(--mint)', fontWeight: 500, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 4 }}>
            {result.category}
          </p>
          <h2 style={{
            fontFamily: 'Fraunces, serif', fontSize: 26, fontWeight: 500,
            color: '#fff', lineHeight: 1.2, marginBottom: 2,
          }}>{result.name}</h2>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', fontStyle: 'italic' }}>
            {result.scientificName}
          </p>
        </div>
        {/* Back button */}
        <button
          onClick={onBack}
          style={{
            position: 'absolute', top: 12, left: 12,
            width: 36, height: 36, borderRadius: '50%',
            background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: 18,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backdropFilter: 'blur(4px)',
          }}
        >‹</button>
      </div>

      {/* Badges row */}
      <div style={{
        display: 'flex', gap: 8, padding: '12px 16px',
        borderBottom: '1px solid var(--border)', flexWrap: 'wrap',
      }}>
        <ConfidenceBadge level={result.confidence} />
        {result.toxicity && <ToxicityBadge label={result.toxicity} />}
      </div>

      {/* Tabs */}
      <div style={{
        display: 'flex', borderBottom: '1px solid var(--border)',
        flexShrink: 0,
      }}>
        {([
          { id: 'info',  label: '📖 Info' },
          { id: 'care',  label: '💚 Care Tips' },
          { id: 'facts', label: '✨ Fun Facts' },
        ] as { id: typeof activeTab; label: string }[]).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              flex: 1, padding: '11px 4px', fontSize: 13,
              background: 'none',
              color: activeTab === tab.id ? 'var(--leaf)' : 'var(--text2)',
              fontWeight: activeTab === tab.id ? 600 : 400,
              borderBottom: activeTab === tab.id ? '2px solid var(--leaf)' : '2px solid transparent',
              transition: 'all 0.15s',
            }}
          >{tab.label}</button>
        ))}
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 16px' }}>
        {activeTab === 'info' && (
          <div className="fade-in">
            <Section title="About" icon="🔬">
              <p style={{ fontSize: 14, lineHeight: 1.75, color: 'var(--text2)' }}>
                {result.description}
              </p>
            </Section>
            {result.habitat && (
              <Section title="Habitat" icon="🌍">
                <div style={{
                  background: 'rgba(107,174,214,0.1)', border: '1px solid rgba(107,174,214,0.2)',
                  borderRadius: 10, padding: '10px 14px',
                }}>
                  <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6 }}>{result.habitat}</p>
                </div>
              </Section>
            )}
          </div>
        )}

        {activeTab === 'care' && (
          <div className="fade-in">
            <Section title="Care & Safety Tips" icon="💚">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {result.careTips.map((tip, i) => (
                  <div key={i} style={{
                    display: 'flex', gap: 12, alignItems: 'flex-start',
                    background: 'var(--paper)', border: '1px solid var(--border)',
                    borderRadius: 10, padding: '12px 14px',
                  }}>
                    <div style={{
                      width: 24, height: 24, borderRadius: '50%', flexShrink: 0,
                      background: 'rgba(61,122,82,0.12)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 13, color: 'var(--leaf)', fontWeight: 600,
                    }}>{i + 1}</div>
                    <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6 }}>{tip}</p>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        )}

        {activeTab === 'facts' && (
          <div className="fade-in">
            <Section title="Did You Know?" icon="✨">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {result.funFacts.map((fact, i) => (
                  <div key={i} style={{
                    background: 'var(--paper)', border: '1px solid var(--border)',
                    borderRadius: 10, padding: '12px 14px',
                    borderLeft: '3px solid var(--gold)',
                  }}>
                    <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6 }}>
                      <span style={{ color: 'var(--gold)', marginRight: 6 }}>★</span>
                      {fact}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        )}
      </div>

      {/* Footer button */}
      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
        <button
          onClick={onRetry}
          style={{
            width: '100%', padding: '12px',
            background: 'var(--paper)', border: '1.5px solid var(--border2)',
            color: 'var(--text)', borderRadius: 12, fontSize: 14,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}
        >📷 Identify Another</button>
      </div>
    </div>
  )
}

// ─── Constants ─────────────────────────────────────────────────────────────────
const var_mint = '#A8D5B5'

// ─── Root App ──────────────────────────────────────────────────────────────────

export default function App() {
  const [phase, setPhase] = useState<AppPhase>('model-loading')
  const [modelProgress, setModelProgress] = useState(0)
  const [mode, setMode] = useState<IdentifyMode>('auto')
  const [imageUrl, setImageUrl] = useState('')
  const [result, setResult] = useState<Identification | null>(null)
  const [history, setHistory] = useState<Identification[]>([])
  const [error, setError] = useState('')

  // Boot SDK + download model
  useEffect(() => {
    ;(async () => {
      try {
        await initSDK()
        const { EventBus } = await import('@runanywhere/web')
        EventBus.shared.on('model.downloadProgress', (evt: any) => {
          setModelProgress((evt.progress ?? 0) * 100)
        })
        await ModelManager.downloadModel(MODEL_ID)
        await ModelManager.loadModel(MODEL_ID)
        setPhase('home')
      } catch (e) {
        console.error(e)
        setError('Failed to load model. Please refresh.')
        setPhase('home')
      }
    })()
  }, [])

  const processFile = useCallback(async (file: File) => {
    setError('')
    try {
      const { rgbPixels, width, height, dataUrl } = await imgToRgb(file)
      setImageUrl(dataUrl)
      setPhase('analyzing')

      const id = await identifyNature(rgbPixels, width, height, mode)
      id.imageDataUrl = dataUrl

      setResult(id)
      setHistory(prev => [id, ...prev].slice(0, 20))
      setPhase('result')
    } catch (e: any) {
      const msg = e?.message || ''
      if (msg.includes('memory access') || msg.includes('RuntimeError')) {
        setError('Memory error — please try another photo.')
      } else {
        setError('Identification failed. Try again with a clearer photo.')
      }
      setPhase('home')
    }
  }, [mode])

  const handleUpload = useCallback((file: File) => processFile(file), [processFile])
  const handleSnap   = useCallback((file: File) => { setPhase('analyzing'); processFile(file) }, [processFile])

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      maxWidth: 480, margin: '0 auto',
      background: 'var(--cream)',
      boxShadow: '0 0 80px rgba(28,58,42,0.08)',
    }}>
      {/* Header — hidden during camera */}
      {phase !== 'camera' && (
        <header style={{
          padding: '12px 16px',
          background: 'var(--paper)',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 22 }}>🌿</span>
            <h1 style={{ fontFamily: 'Fraunces, serif', fontSize: 20, fontWeight: 500, color: 'var(--forest)' }}>
              NatureSnap
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{
              width: 7, height: 7, borderRadius: '50%',
              background: phase === 'home' || phase === 'result' ? 'var(--leaf)' : 'var(--sand)',
              transition: 'background 0.4s',
            }} />
            <span style={{ fontSize: 11, color: 'var(--text3)' }}>
              {phase === 'model-loading' ? 'Loading…' : 'On-device AI'}
            </span>
          </div>
        </header>
      )}

      {/* Error banner */}
      {error && (
        <div style={{
          padding: '10px 16px', background: '#FEF2F2',
          borderBottom: '1px solid #FECACA',
          display: 'flex', alignItems: 'center', gap: 8,
          color: '#991B1B', fontSize: 13, flexShrink: 0,
        }}>
          <span>⚠️</span>
          <span style={{ flex: 1 }}>{error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', color: '#991B1B', fontSize: 16 }}>✕</button>
        </div>
      )}

      {/* Views */}
      {phase === 'model-loading' && <ModelLoadingScreen progress={modelProgress} />}

      {phase === 'home' && (
        <HomeScreen
          onCapture={() => setPhase('camera')}
          onUpload={handleUpload}
          mode={mode}
          setMode={setMode}
          history={history}
          onOpenHistory={id => { setResult(id); setPhase('result') }}
        />
      )}

      {phase === 'camera' && (
        <CameraScreen
          onSnap={handleSnap}
          onCancel={() => setPhase('home')}
        />
      )}

      {phase === 'analyzing' && <AnalyzingScreen imageUrl={imageUrl} />}

      {phase === 'result' && result && (
        <ResultScreen
          result={result}
          onBack={() => setPhase('home')}
          onRetry={() => setPhase('home')}
        />
      )}
    </div>
  )
}
