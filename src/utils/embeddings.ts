import { pipeline, env } from '@xenova/transformers'

// Skip local model checks, force downloading from HF Hub if not present
env.allowLocalModels = false
env.useBrowserCache = false

type FeatureExtractionPipeline = (
  text: string,
  options: { pooling: 'mean'; normalize: boolean }
) => Promise<{ data: Iterable<number> }>

class PipelineSingleton {
  static instance: FeatureExtractionPipeline | null = null
  static loadingPromise: Promise<FeatureExtractionPipeline> | null = null

  static async getInstance() {
    if (this.instance !== null) return this.instance
    if (this.loadingPromise === null) {
      this.loadingPromise = (
        pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2') as Promise<FeatureExtractionPipeline>
      )
        .then((extractor) => {
          this.instance = extractor
          return extractor
        })
        .catch((err) => {
          this.loadingPromise = null
          throw err
        })
    }
    return this.loadingPromise
  }
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const extractor = await PipelineSingleton.getInstance()
  const output = await extractor(text, { pooling: 'mean', normalize: true })
  return Array.from(output.data)
}
