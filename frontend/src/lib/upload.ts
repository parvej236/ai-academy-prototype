/* Upload a file with progress (fetch can't report upload progress). Retries
   once after refreshing the session if the access cookie had expired. */
export function uploadWithProgress<T>(path: string, file: File, onProgress: (pct: number) => void, retry = true, fields: Record<string, string> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = async () => {
      if (xhr.status === 401 && retry) {
        const ok = await fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin" })
          .then((r) => r.ok || r.status === 409)
          .catch(() => false);
        if (ok) return uploadWithProgress<T>(path, file, onProgress, false, fields).then(resolve, reject);
      }
      let data: { detail?: { message?: string } } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(new Error(data.detail?.message ?? (xhr.status === 413 ? "That file is too large." : "The upload failed. Try again.")));
    };
    xhr.onerror = () => reject(new Error("Can't reach the server. Check your connection and try again."));
    const form = new FormData();
    form.append("file", file);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    xhr.send(form);
  });
}
