import { RunAnywhere, SDKEnvironment, LLMFramework, ModelCategory } from '@runanywhere/web'
import { LlamaCPP, VLMWorkerBridge } from '@runanywhere/web-llamacpp'

// @ts-ignore
import vlmWorkerUrl from './workers/vlm-worker?worker&url'

let _initPromise: Promise<void> | null = null

export async function initSDK(): Promise<void> {
  if (_initPromise) return _initPromise
  _initPromise = (async () => {
    await RunAnywhere.initialize({ environment: SDKEnvironment.Production, debug: false })
    await LlamaCPP.register()

    RunAnywhere.registerModels([
      {
        id: 'lfm2-vl-450m-q4_0',
        name: 'LFM2-VL 450M',
        repo: 'runanywhere/LFM2-VL-450M-GGUF',
        files: ['LFM2-VL-450M-Q4_0.gguf', 'mmproj-LFM2-VL-450M-Q8_0.gguf'],
        framework: LLMFramework.LlamaCpp,
        modality: ModelCategory.Multimodal,
        memoryRequirement: 500_000_000,
      },
    ])

    VLMWorkerBridge.shared.workerUrl = vlmWorkerUrl
    RunAnywhere.setVLMLoader({
      get isInitialized() { return VLMWorkerBridge.shared.isInitialized },
      init: () => VLMWorkerBridge.shared.init(),
      loadModel: (params) => VLMWorkerBridge.shared.loadModel(params),
      unloadModel: () => VLMWorkerBridge.shared.unloadModel(),
    })
  })()
  return _initPromise
}

export const MODEL_ID = 'lfm2-vl-450m-q4_0'
