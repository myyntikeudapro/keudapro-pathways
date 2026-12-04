// Reads the text of a file in the browser for AI-assisted imports. Nothing is uploaded here.

export const DOCUMENT_ACCEPT = '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

export type DocumentKind = 'pdf' | 'docx' | 'txt';

/** File type by extension first (phones often send an empty MIME type). */
export function documentKind(file: { name: string; type?: string }): DocumentKind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (name.endsWith('.txt') || file.type === 'text/plain') return 'txt';
  return null;
}

export async function pdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map(it => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join(''));
  }
  return pages.join('\n\n');
}

/** Text of a PDF, Word (.docx) or plain-text file; throws for other types. */
export async function documentText(file: File): Promise<string> {
  const kind = documentKind(file);
  if (kind === 'pdf') return pdfText(file);
  if (kind === 'docx') {
    // The browser build is a UMD bundle: depending on the bundler it arrives as the module or its default export.
    const mod = await import('mammoth/mammoth.browser') as typeof import('mammoth/mammoth.browser') & { default?: typeof import('mammoth/mammoth.browser') };
    return (await (mod.default ?? mod).extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  if (kind === 'txt') return file.text();
  throw new Error('UNSUPPORTED_DOCUMENT');
}
