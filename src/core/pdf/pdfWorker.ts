import { GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Vite resolves the package asset in development and emits a hashed file in production.
GlobalWorkerOptions.workerSrc = new URL(workerUrl, import.meta.url).href;
