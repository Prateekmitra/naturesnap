import { VLMWorkerBridge } from '@runanywhere/web-llamacpp'
import type { Identification, IdentifyMode } from './types'

export async function identifyNature(
  rgbPixels: Uint8Array,
  width: number,
  height: number,
  mode: IdentifyMode
): Promise<Identification> {
  const modeHint =
    mode === 'plant'  ? 'Focus on identifying plants, flowers, or trees.' :
    mode === 'animal' ? 'Focus on identifying animals, birds, or insects.' :
    'Identify whatever living thing you see — plant, animal, bird, or insect.'

  const prompt = `You are an expert naturalist and botanist. ${modeHint}

Look at this image and identify the species. Then respond in EXACTLY this format and nothing else:

NAME: [common name]
SCIENTIFIC: [scientific name or "Unknown"]
CATEGORY: [e.g. Flowering Plant / Succulent / Tree / Bird / Mammal / Reptile / Insect / Fish]
CONFIDENCE: [High / Medium / Low]
DESCRIPTION: [2-3 sentences describing what this is and what makes it distinctive]
HABITAT: [where it naturally lives, one sentence]
TOXICITY: [Safe / Mildly toxic / Toxic to pets / Toxic to humans / Unknown]
CARE TIP 1: [practical care or interaction tip]
CARE TIP 2: [another useful tip]
CARE TIP 3: [another useful tip]
FUN FACT 1: [interesting fact about this species]
FUN FACT 2: [another interesting fact]`

  const result = await VLMWorkerBridge.shared.process(
    rgbPixels, width, height, prompt,
    { maxTokens: 500, temperature: 0.4 }
  )

  return parseResult(result.text, mode)
}

function parseResult(raw: string, mode: IdentifyMode): Identification {
  const get = (key: string) =>
    raw.match(new RegExp(`${key}:\\s*(.+)`, 'i'))?.[1]?.trim() ?? ''

  const getNumbered = (prefix: string): string[] => {
    const results: string[] = []
    for (let i = 1; i <= 5; i++) {
      const val = get(`${prefix} ${i}`)
      if (val && val.length > 2) results.push(val)
    }
    return results
  }

  const name           = get('NAME')           || 'Unknown Species'
  const scientificName = get('SCIENTIFIC')     || 'Species unknown'
  const category       = get('CATEGORY')       || (mode === 'plant' ? 'Plant' : 'Animal')
  const confidence     = get('CONFIDENCE')     || 'Medium'
  const description    = get('DESCRIPTION')    || raw.slice(0, 200)
  const habitat        = get('HABITAT')        || ''
  const toxicity       = get('TOXICITY')       || 'Unknown'
  const careTips       = getNumbered('CARE TIP')
  const funFacts       = getNumbered('FUN FACT')

  return {
    id: `id_${Date.now()}`,
    imageDataUrl: '',   // filled in by caller
    mode,
    name,
    scientificName,
    category,
    confidence,
    description,
    careTips: careTips.length ? careTips : ['Observe from a safe distance.'],
    funFacts: funFacts.length ? funFacts : ['Nature is full of surprises!'],
    toxicity,
    habitat,
    timestamp: Date.now(),
  }
}
