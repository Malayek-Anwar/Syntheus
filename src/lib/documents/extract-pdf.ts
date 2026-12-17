import { PDFParse } from 'pdf-parse'

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer })

  try {
    // Disable synthetic page boundary markers so scanned/blank PDFs resolve to empty text.
    const result = await parser.getText({ pageJoiner: '' })
    return result.text
  } finally {
    await parser.destroy()
  }
}
