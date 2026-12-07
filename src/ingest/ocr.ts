import type { ImportProgress } from './types'

/**
 * Runs in-browser OCR so screenshots never leave the device. Tesseract.js is
 * loaded on demand (it's large), and its worker, WASM core and English model
 * are fetched from the jsDelivr CDN on first use and then cached by the browser.
 */
/** Returns the recognized text of each image, in order. */
export async function recognizeImages(
  files: File[],
  onProgress?: (progress: ImportProgress) => void,
): Promise<string[]> {
  const { createWorker } = await import('tesseract.js')
  let current = 0
  const report = (label: string, fraction: number) =>
    onProgress?.({ label, progress: (current + fraction) / files.length })

  report('Loading text recognition…', 0)
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        report(files.length > 1 ? `Reading screenshot ${current + 1} of ${files.length}…` : 'Reading screenshot…', m.progress)
      }
    },
  })

  try {
    const texts: string[] = []
    for (const file of files) {
      const { data } = await worker.recognize(file)
      texts.push(data.text)
      current++
    }
    return texts
  } finally {
    await worker.terminate()
  }
}
