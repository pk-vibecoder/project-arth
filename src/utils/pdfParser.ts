import * as pdfjsLib from 'pdfjs-dist';
import { parseBankPdfLines } from '../engine/statementParser';
import type { Category, Transaction } from '../engine/types';

// Use bundled worker via Vite URL
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export async function parsePdfStatement(
  file: File,
  learnedRules: Record<string, Category>,
  password?: string,
): Promise<Transaction[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    password: password || undefined,
  }).promise;
  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const rowBuckets = new Map<number, Array<{ x: number; str: string }>>();

    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 3) * 3;
      const x = item.transform[4];
      const bucket = rowBuckets.get(y) ?? [];
      bucket.push({ x, str: item.str });
      rowBuckets.set(y, bucket);
    }

    const sortedYs = Array.from(rowBuckets.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const cells = rowBuckets.get(y)!.sort((a, b) => a.x - b.x);
      allLines.push(cells.map((c) => c.str).join(' '));
    }
  }

  return parseBankPdfLines(allLines, learnedRules);
}
