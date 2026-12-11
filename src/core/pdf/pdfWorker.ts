import { GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import rendererUrl from 'pdfjs-dist/legacy/build/pdf.renderer.min.mjs?url';

// Vite resolves package assets in development and emits hashed files in production.
GlobalWorkerOptions.workerSrc = new URL(workerUrl, import.meta.url).href;
GlobalWorkerOptions.rendererSrc = new URL(rendererUrl, import.meta.url).href;
