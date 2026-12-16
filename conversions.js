import { fileExtension, fileMime, isAnimatedImage, validateFile } from './file-validation.js';

const maxPdfPages = 200;
const maxImagePixels = 24 * 1024 * 1024;
const maxRenderedBytes = 100 * 1024 * 1024;

const stem = name => name.slice(0, name.lastIndexOf('.'));
const named = (blob, name, message = 'Ready to download.') => ({ blob, name, message });

function checkPages(count) {
  if (count < 1) throw new Error('The PDF has no pages.');
  if (count > maxPdfPages) throw new Error(`Process up to ${maxPdfPages} PDF pages at a time.`);
}

async function archive(entries) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const [name, blob] of entries) zip.file(name, blob);
  return zip.generateAsync({ type: 'blob' });
}

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === type) resolve(blob);
      else reject(new Error('This browser could not encode the image.'));
    }, type, quality);
  });
}

async function withPdf(file, action) {
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl;
  const assetUrl = directory => new URL('./pdfjs/' + directory + '/', document.baseURI).href;
  const task = getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: assetUrl('cmaps'),
    iccUrl: assetUrl('iccs'),
    standardFontDataUrl: assetUrl('standard_fonts'),
    wasmUrl: assetUrl('wasm'),
    enableXfa: false,
    canvasMaxAreaInBytes: maxImagePixels * 4,
  });
  try {
    const pdf = await task.promise;
    checkPages(pdf.numPages);
    return await action(pdf);
  } finally {
    await task.destroy();
  }
}

async function eachPage(pdf, progress, action) {
  let renderedBytes = 0;
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    try {
      renderedBytes += (await action(page, number)) ?? 0;
      if (renderedBytes > maxRenderedBytes) {
        throw new Error('The rendered pages exceed 100 MiB. Process fewer pages at a time.');
      }
    } finally {
      page.cleanup();
    }
    progress(number, pdf.numPages);
  }
}

async function renderJpeg(page, scale, quality) {
  const size = page.getViewport({ scale: 1 });
  if (!(size.width > 0 && size.height > 0 && Number.isFinite(size.width * size.height))) {
    throw new Error('The PDF has an invalid page size.');
  }
  const viewport = page.getViewport({ scale: Math.min(scale, 4096 / Math.max(size.width, size.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  try {
    await page.render({ canvas, viewport }).promise;
    return await encode(canvas, 'image/jpeg', quality);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function merge(files, progress) {
  if (files.length < 2) throw new Error('Select at least two PDFs to merge.');
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  for (const [index, file] of files.entries()) {
    const input = await PDFDocument.load(await file.arrayBuffer());
    checkPages(merged.getPageCount() + input.getPageCount());
    for (const page of await merged.copyPages(input, input.getPageIndices())) merged.addPage(page);
    progress(index + 1, files.length);
  }
  return named(new Blob([await merged.save()], { type: 'application/pdf' }), 'merged.pdf');
}

async function jpg(file, progress) {
  return withPdf(file, async pdf => {
    const pages = [];
    await eachPage(pdf, progress, async (page, number) => {
      const name = pdf.numPages === 1 ? stem(file.name) + '.jpg' : 'page-' + number + '.jpg';
      const jpeg = await renderJpeg(page, 2, 0.92);
      pages.push([name, jpeg]);
      return jpeg.size;
    });
    if (pages.length === 1) return named(pages[0][1], pages[0][0]);
    return named(await archive(pages), stem(file.name) + '-jpg.zip');
  });
}

async function word(file, progress) {
  const { Document, Packer, Paragraph } = await import('docx');
  return withPdf(file, async pdf => {
    const paragraphs = [];
    let hasText = false;
    await eachPage(pdf, progress, async (page, number) => {
      const { items } = await page.getTextContent();
      const text = items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('').trim();
      hasText ||= Boolean(text);
      for (const [index, line] of text.split('\n').entries()) {
        paragraphs.push(new Paragraph({ text: line, pageBreakBefore: index === 0 && number > 1 }));
      }
    });
    if (!hasText) throw new Error('This PDF has no selectable text to export.');
    const document = new Document({ sections: [{ children: paragraphs }] });
    return named(await Packer.toBlob(document), stem(file.name) + '.docx');
  });
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function ppt(file, progress) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  return withPdf(file, async pdf => {
    const presentation = new PptxGenJS();
    const size = { width: 10, height: 5.625 };
    presentation.defineLayout({ name: 'PDF', ...size });
    presentation.layout = 'PDF';
    await eachPage(pdf, progress, async page => {
      const jpeg = await renderJpeg(page, 2, 0.92);
      const data = await dataUrl(jpeg);
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min(size.width / viewport.width, size.height / viewport.height);
      const w = viewport.width * scale;
      const h = viewport.height * scale;
      presentation.addSlide().addImage({ data, w, h, x: (size.width - w) / 2, y: (size.height - h) / 2 });
      return jpeg.size;
    });
    const blob = await presentation.write({ outputType: 'blob' });
    return named(blob, stem(file.name) + '.pptx');
  });
}

function savings(before, after) {
  const percent = (100 * (before - after) / before).toFixed(1);
  return 'Ready to download. Saved ' + percent + '%.';
}

async function compressPdf(file, level, progress) {
  const { PDFDocument } = await import('pdf-lib');
  const profiles = { 2: [1.5, 0.75], 3: [1, 0.55] };
  let bytes;
  if (level === '1') {
    const original = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    checkPages(original.getPageCount());
    bytes = await original.save({ useObjectStreams: true });
    progress(1, 1);
  } else {
    const [scale, quality] = profiles[level];
    bytes = await withPdf(file, async pdf => {
      const output = await PDFDocument.create();
      await eachPage(pdf, progress, async page => {
        const { width, height } = page.getViewport({ scale: 1 });
        const jpeg = await renderJpeg(page, scale, quality);
        const image = await output.embedJpg(await jpeg.arrayBuffer());
        output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
        return jpeg.size;
      });
      return output.save();
    });
  }
  if (bytes.length >= file.size) {
    return named(file.slice(0, file.size, fileMime(file.name)), file.name, 'The original PDF is smaller or the same size.');
  }
  return named(new Blob([bytes], { type: 'application/pdf' }), stem(file.name) + '-compressed.pdf', savings(file.size, bytes.length));
}

async function compressImage(file, quality) {
  const ext = fileExtension(file.name);
  if (await isAnimatedImage(file)) return file;

  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    if (image.width * image.height > maxImagePixels || Math.max(image.width, image.height) > 8192) {
      throw new Error('Use images up to 24 megapixels and 8,192 pixels per side.');
    }
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return await encode(canvas, ext === 'png' ? 'image/webp' : fileMime(file.name), quality);
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}

async function compressImages(files, quality, progress) {
  const entries = [];
  let before = 0;
  let after = 0;
  for (const [index, file] of files.entries()) {
    const encoded = await compressImage(file, Number(quality) / 100);
    const isSmaller = encoded.size < file.size;
    const blob = isSmaller ? encoded : file.slice(0, file.size, fileMime(file.name));
    const name = isSmaller ? stem(file.name) + '-compressed.' + blob.type.split('/')[1] : file.name;
    entries.push([name.replace(/[/\\]/g, '_'), blob]);
    before += file.size;
    after += blob.size;
    progress(index + 1, files.length);
  }
  const message = after < before ? savings(before, after) : 'No smaller images were produced. The originals are available.';
  if (entries.length === 1) return named(entries[0][1], entries[0][0], message);
  const distinctEntries = entries.map(([name, blob], index) => [(index + 1) + '-' + name, blob]);
  return named(await archive(distinctEntries), 'images.zip', message);
}

export async function convert(tool, files, quality, progress) {
  for (const file of files) await validateFile(tool, file);
  const [file] = files;
  switch (tool) {
    case 'merge': return merge(files, progress);
    case 'jpg': return jpg(file, progress);
    case 'word': return word(file, progress);
    case 'ppt': return ppt(file, progress);
    case 'cpdf': return compressPdf(file, quality, progress);
    case 'cimg': return compressImages(files, quality, progress);
    default: throw new Error('Unknown conversion tool.');
  }
}
