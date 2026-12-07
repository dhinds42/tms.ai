export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export function validateDocumentSize(file: { size: number }) {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Select a nonempty file.');
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error('File too large (max 10MB)');
}

/** This bounds UI waiting; it does not claim to cancel an SDK/server operation. */
export function withUploadTimeout<T>(work: Promise<T>, milliseconds = 30000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Upload timed out. Its outcome is unknown; check Documents before retrying.')), milliseconds);
    work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

export function validateDocumentFile(file: { size: number; type: string }): void {
  validateDocumentSize(file);
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) throw new Error('Invalid file type');
}
