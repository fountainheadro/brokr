/**
 * Centralized lazy dynamic loaders for heavy native & WASM libraries.
 *
 * Per ARCHITECTURE_RULES.md §4.2, heavy server packages (`sharp`, `jimp`,
 * `pdf-lib`, `@pdf-lib/fontkit`, `mammoth`, `puppeteer`) MUST NOT be eagerly
 * imported at top-level module scope. Loading them on first actual request
 * reduces baseline Node/Cloud Run RAM usage and accelerates cold starts.
 */

type SharpFn = typeof import("sharp")["default"];
type JimpModule = typeof import("jimp");
type JimpWebpModule = typeof import("@jimp/wasm-webp");
type PdfLibModule = typeof import("pdf-lib");
type FontkitModule = typeof import("@pdf-lib/fontkit");
type MammothModule = typeof import("mammoth");
type PuppeteerModule = typeof import("puppeteer");

let sharpPromise: Promise<SharpFn> | null = null;
let jimpWithWebpPromise: Promise<{ Jimp: any; jimpModule: JimpModule }> | null = null;
let pdfLibPromise: Promise<{ pdfLib: PdfLibModule; fontkit: any }> | null = null;
let mammothPromise: Promise<MammothModule> | null = null;
let puppeteerPromise: Promise<PuppeteerModule> | null = null;

/**
 * Lazily loads `sharp` on first image processing operation and caches the module.
 */
export function loadSharp(): Promise<SharpFn> {
  if (!sharpPromise) {
    sharpPromise = import("sharp").then((mod) => {
      const sharp = (mod.default || mod) as SharpFn;
      try {
        sharp.cache({ memory: 32, files: 0, items: 64 });
        sharp.concurrency(2);
      } catch {
        // Ignore in environments where sharp cache tuning is unavailable
      }
      return sharp;
    });
  }
  return sharpPromise;
}

/**
 * Lazily loads `jimp` + `@jimp/wasm-webp` and builds a shared Jimp constructor with WebP support.
 */
export function loadJimpWithWebp(): Promise<{ Jimp: any; jimpModule: JimpModule }> {
  if (!jimpWithWebpPromise) {
    jimpWithWebpPromise = (async () => {
      const [jimpModule, jimpCore] = await Promise.all([
        import("jimp"),
        import("@jimp/core"),
      ]);
      let webpFormat: any = null;
      try {
        const webpMod: JimpWebpModule = await import("@jimp/wasm-webp");
        webpFormat = (webpMod as any).default || webpMod;
      } catch {
        webpFormat = null;
      }
      const formats = webpFormat
        ? [...jimpModule.defaultFormats, webpFormat]
        : [...jimpModule.defaultFormats];
      const Jimp =
        typeof jimpCore.createJimp === "function"
          ? jimpCore.createJimp({
              formats,
              plugins: jimpModule.defaultPlugins,
            })
          : jimpModule.Jimp;
      return { Jimp, jimpModule };
    })();
  }
  return jimpWithWebpPromise;
}

/**
 * Lazily loads `pdf-lib` and `@pdf-lib/fontkit` on first PDF generation request.
 */
export function loadPdfLib(): Promise<{ pdfLib: PdfLibModule; fontkit: any }> {
  if (!pdfLibPromise) {
    pdfLibPromise = Promise.all([
      import("pdf-lib"),
      import("@pdf-lib/fontkit"),
    ]).then(([pdfLib, fontkitMod]) => ({
      pdfLib,
      fontkit: (fontkitMod as any).default || fontkitMod,
    }));
  }
  return pdfLibPromise;
}

/**
 * Lazily loads `mammoth` on first DOCX-to-HTML/PDF conversion request.
 */
export function loadMammoth(): Promise<MammothModule> {
  if (!mammothPromise) {
    mammothPromise = import("mammoth").then((mod) => ((mod as any).default || mod) as MammothModule);
  }
  return mammothPromise;
}

/**
 * Lazily loads `puppeteer` on first headless browser crawl request.
 */
export function loadPuppeteer(): Promise<PuppeteerModule> {
  if (!puppeteerPromise) {
    puppeteerPromise = import("puppeteer").then(
      (mod) => ((mod as any).default || mod) as PuppeteerModule
    );
  }
  return puppeteerPromise;
}
