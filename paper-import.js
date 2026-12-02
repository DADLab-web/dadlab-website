(() => {
  'use strict';

  const base = new URL('assets/vendor/', document.currentScript.src);
  const content = window.DADLABContent;
  const rasterExtensions = /^image\/(?:png|jpeg|gif|webp)$/i;
  const sectionHeading = /^(?:abstract|keywords|introduction|literature review|methods?(?: and materials)?|materials and methods|results?(?: and discussion)?|discussion|conclusions?|acknowledg(?:e)?ments?|references|bibliography|摘要|关键词|引言|绪论|研究方法|材料与方法|研究结果|结果与讨论|结果|讨论|结论|致谢|参考文献)\s*[:：]?$/i;
  let wordLibrary;

  function getWordLibrary() {
    if (!wordLibrary) {
      wordLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('mammoth/mammoth.min.js', base);
        script.onload = () => resolve(window.mammoth);
        script.onerror = () => reject(new Error('无法加载 Word 导入组件。'));
        document.head.append(script);
      }).catch(error => {
        wordLibrary = null;
        throw error;
      });
    }
    return wordLibrary;
  }

  function coverFromTitle(title) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eef6f8';
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = '#00758f';
    ctx.fillRect(0, 0, 10, 480);
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText('DADLab', 48, 77);
    ctx.fillStyle = '#002c69';
    ctx.font = 'bold 38px Arial, "PingFang SC", sans-serif';
    const lines = [];
    let line = '';
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(title)) {
      if (line && ctx.measureText(line + part.segment).width > 544) {
        lines.push(line.trim());
        line = '';
      }
      line += line ? part.segment : part.segment.trimStart();
      if (lines.length === 6) break;
    }
    if (line.trim()) lines.push(line.trim());
    lines.slice(0, 6).forEach((text, index) => {
      ctx.fillText(text + (index === 5 && lines.length > 6 ? '…' : ''), 48, 152 + index * 49, 544);
    });
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  function isHeading(text) {
    return sectionHeading.test(text.replace(/^\d+(?:\.\d+)*\.?\s+/, ''));
  }

  async function resizeImage(file) {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.89);
    } finally {
      image.close();
    }
  }

  function textBlock(lines) {
    const body = document.createElement('div');
    for (const line of lines) {
      const paragraph = document.createElement(isHeading(line) ? 'h2' : 'p');
      paragraph.textContent = line;
      body.append(paragraph);
    }
    return body;
  }

  async function word(file, { type = 'paper', recognize } = {}) {
    const mammoth = await getWordLibrary();
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
      externalFileAccess: false,
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='标题'] => h1:fresh",
        "p[style-name='Caption'] => p.paper-caption:fresh", "p[style-name='题注'] => p.paper-caption:fresh"],
      convertImage: mammoth.images.imgElement(async image => {
        if (!rasterExtensions.test(image.contentType)) return {};
        const mime = image.contentType.toLowerCase();
        const bytes = await image.readAsArrayBuffer();
        if (bytes.byteLength > 800_000 && mime !== 'image/gif') {
          return { src: await resizeImage(new Blob([bytes], { type: mime })) };
        }
        return { src: 'data:' + mime + ';base64,' + await image.readAsBase64String() };
      }),
    });
    const fragment = document.createElement('template');
    fragment.innerHTML = result.value;
    const first = fragment.content.firstElementChild;
    const heading = first?.textContent.trim();
    const hasTitle = heading && heading.length <= 300 && !isHeading(heading) &&
      (first.tagName === 'H1' || (first.tagName === 'P' && !/[。.!?！？]$/.test(heading)));
    const title = hasTitle ? heading : file.name.replace(/\.docx$/i, '');
    if (hasTitle) first.remove();
    for (const paragraph of [...fragment.content.children]) {
      if (paragraph.tagName === 'P' && isHeading(paragraph.textContent.trim())) {
        const heading = document.createElement('h2');
        heading.textContent = paragraph.textContent.trim();
        paragraph.replaceWith(heading);
      }
    }
    if (!fragment.content.textContent.trim() && recognize) {
      for (const image of fragment.content.querySelectorAll('img')) {
        const lines = await recognize(image.getAttribute('src'));
        fragment.content.append(...textBlock(lines).childNodes);
      }
    }
    const body = content.normalizeDocument(fragment.innerHTML, type);
    if (!body.textContent.trim() && !body.querySelector('img')) throw new Error('文档中没有识别到可排版的正文。');
    return {
      title, html: body.innerHTML, source: body.dataset.paperSource,
      image: body.querySelector('img')?.getAttribute('src') || coverFromTitle(title),
      message: result.messages.length ? '已导入 Word。请核对图表、公式和章节。' : '已导入 Word，可在预览中修改正文。',
    };
  }

  function pdfLines(items) {
    const lines = [];
    let text = '';
    let y;
    let size = 0;
    function finish() {
      if (text.trim()) lines.push({ text: text.trim(), y, size });
      text = '';
      size = 0;
    }
    for (const item of items) {
      if (typeof item.str !== 'string') continue;
      const nextY = item.transform[5];
      if (text && Math.abs(y - nextY) > Math.max(2, size / 2)) finish();
      if (!text) y = nextY;
      text += item.str;
      size = Math.max(size, item.height);
      if (item.hasEOL) finish();
    }
    finish();
    return lines;
  }

  function pdfParagraphs(lines, body) {
    let paragraph = [];
    function finish() {
      if (!paragraph.length) return;
      const node = document.createElement('p');
      node.textContent = paragraph.join(' ').replace(/([\u3400-\u9fff]) ([\u3400-\u9fff])/g, '$1$2');
      body.append(node);
      paragraph = [];
    }
    let previous;
    for (const line of lines) {
      if (previous && Math.abs(previous.y - line.y) > Math.max(previous.size, line.size, 1) * 1.65) finish();
      if (isHeading(line.text)) {
        finish();
        const heading = document.createElement('h2');
        heading.textContent = line.text;
        body.append(heading);
      } else {
        paragraph.push(line.text);
        if (/[。！？!?]$/.test(line.text)) finish();
      }
      previous = line;
    }
    finish();
  }

  async function renderPdfImage(page, width) {
    const size = page.getViewport({ scale: 1 });
    const view = page.getViewport({ scale: Math.min(2.5, width / size.width) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(view.width);
    canvas.height = Math.ceil(view.height);
    await page.render({ canvas, viewport: view }).promise;
    return canvas.toDataURL('image/jpeg', .9);
  }

  async function pdf(file, { type = 'paper', recognize } = {}) {
    if (location.protocol === 'file:') throw new Error('PDF 导入需要通过网站或「启动内容编辑器」打开编辑页。');
    const pdfBase = new URL('pdfjs/', base);
    const library = await import(new URL('pdf.min.mjs', pdfBase).href);
    library.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', pdfBase).href;
    const task = library.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: new URL('cmaps/', pdfBase).href, cMapPacked: true,
      standardFontDataUrl: new URL('standard_fonts/', pdfBase).href,
      wasmUrl: new URL('wasm/', pdfBase).href,
      isEvalSupported: false,
      enableXfa: false,
    });
    try {
      const documentPdf = await task.promise;
      const { info } = await documentPdf.getMetadata();
      const first = await documentPdf.getPage(1);
      let ocrPages = 0;
      async function readPage(page) {
        const lines = pdfLines((await page.getTextContent()).items);
        if (lines.length || !recognize) return lines;
        const image = await renderPdfImage(page, 1500);
        const recognized = await recognize(image);
        if (recognized.length) ocrPages++;
        return recognized.map((text, index) => ({ text, y: -index * 25, size: 12 }));
      }
      const firstLines = await readPage(first);
      const candidates = firstLines.slice(0, 12).filter(line =>
        line.text.length >= 12 && line.text.length <= 300 && !isHeading(line.text));
      candidates.sort((a, b) => b.size - a.size);
      const metadata = info.Title?.trim();
      const title = metadata && metadata.length <= 300 && !/^untitled$/i.test(metadata)
        ? metadata : candidates[0]?.text || file.name.replace(/\.pdf$/i, '');
      const body = document.createElement('div');
      pdfParagraphs(firstLines.filter(line => line.text !== title), body);
      for (let pageNumber = 2; pageNumber <= documentPdf.numPages; pageNumber++) {
        const page = await documentPdf.getPage(pageNumber);
        pdfParagraphs(await readPage(page), body);
        page.cleanup();
      }
      const scanned = !body.textContent.trim();
      if (scanned && type === 'paper') body.append(Object.assign(document.createElement('p'), {
        textContent: '本篇论文以 PDF 原件提供，可从页面上方下载。',
      }));
      let image = coverFromTitle(title);
      if (type !== 'member') {
        try {
          image = await renderPdfImage(first, 800);
        } catch {
          // The title cover is still available if the first page cannot be rendered.
        }
      }
      const original = type === 'paper' ? await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('无法保存 PDF 原件。'));
        reader.readAsDataURL(new Blob([file], { type: 'application/pdf' }));
      }) : '';
      const formatted = content.normalizeDocument(body.innerHTML, type);
      return {
        title, html: formatted.innerHTML, source: formatted.dataset.paperSource, image, pdf: original,
        message: ocrPages ? '已识别 PDF 扫描页的文字，请核对正文。' :
          scanned ? (type === 'paper' ? '这是扫描件，已保留 PDF 原件，请补充网页简介。' :
            '这份 PDF 没有可用文字，请用本地编辑器扫描，或填写正文。') :
          '已导入 PDF 文字，请核对段落顺序。',
      };
    } finally {
      await task.destroy();
    }
  }

  window.DADLABPaperImport = { word, pdf, coverFromTitle, textBlock, resizeImage };
})();
