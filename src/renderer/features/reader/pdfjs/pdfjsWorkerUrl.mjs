const pdfJsWorkerUrl = new URL(
  '../../../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
  import.meta.url,
).toString();

export default pdfJsWorkerUrl;
