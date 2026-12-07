export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export function validateDocumentSize(file: { size: number }) {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Select a nonempty file.');
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error('File exceeds the 10 MiB upload limit.');
}

/** This bounds UI waiting; it does not claim to cancel an SDK/server operation. */
export function withUploadTimeout<T>(work: Promise<T>, milliseconds = 30000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Upload timed out. Its outcome is unknown; check Documents before retrying.')), milliseconds);
    work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}
