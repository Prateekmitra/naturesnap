export type IdentifyMode = 'plant' | 'animal' | 'auto'

export interface Identification {
  id: string
  imageDataUrl: string
  mode: IdentifyMode
  name: string
  scientificName: string
  category: string        // e.g. "Flowering Plant", "Mammal", "Bird"
  confidence: string      // e.g. "High", "Medium"
  description: string
  careTips: string[]
  funFacts: string[]
  toxicity?: string       // e.g. "Toxic to pets", "Safe"
  habitat?: string
  timestamp: number
}

export type AppPhase =
  | 'model-loading'
  | 'home'
  | 'camera'
  | 'analyzing'
  | 'result'
