import { prepareZXingModule, type ReaderOptions, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

let prepared = false

function prepareReader(): void {
  if (prepared) return
  prepared = true
  // The WASM binary is bundled with the app; nothing is fetched at runtime.
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? wasmUrl : `${prefix}${path}`,
    },
  })
}

const OPTIONS: ReaderOptions = {
  formats: ['QRCode'],
  tryHarder: true,
  tryInvert: false,
  maxNumberOfSymbols: 1,
}

/** Decode one QR code from an image file or blob. Returns its text, or null when none was found. */
export async function decodeQrFromBlob(blob: Blob): Promise<string | null> {
  prepareReader()
  try {
    const results = await readBarcodes(blob, OPTIONS)
    const text = results.find((result) => result.text)?.text
    return text && text.length > 0 ? text : null
  } catch {
    return null
  }
}

/** Decode one QR code from a video frame. Returns its text, or null when none was found. */
export async function decodeQrFromImageData(imageData: ImageData): Promise<string | null> {
  prepareReader()
  try {
    const results = await readBarcodes(imageData, OPTIONS)
    const text = results.find((result) => result.text)?.text
    return text && text.length > 0 ? text : null
  } catch {
    return null
  }
}
