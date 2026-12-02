// Registro atômico: mídia e configuração não podem divergir. Nunca vai ao backend.
export const BANCO_TELA = "machine-compose-tela";
export interface RegistroTela {
  versao: 1; blob: Blob | null; inicial: boolean; ativa: boolean; pausada: boolean; titulo: string; galeriaId?: string | null;
}
export function validarRegistro(valor: unknown): RegistroTela {
  const r = valor as RegistroTela | null;
  if (!r || r.versao !== 1 || !(r.blob === null || r.blob instanceof Blob) ||
    typeof r.inicial !== "boolean" || typeof r.ativa !== "boolean" || typeof r.pausada !== "boolean" ||
    (r.galeriaId !== undefined && r.galeriaId !== null && (typeof r.galeriaId !== "string" || !/^[a-z0-9_-]{1,80}$/.test(r.galeriaId))) ||
    typeof r.titulo !== "string" || r.titulo.length > 300 || (r.inicial && r.blob !== null) ||
    (r.ativa && !r.inicial && r.blob === null)) throw new Error("Personalização salva inválida.");
  return r;
}
function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(BANCO_TELA, 1);
    let encerrado = false;
    const timer = setTimeout(() => { encerrado = true; reject(new Error("Armazenamento indisponível.")); }, 4000);
    const falhou = () => { encerrado = true; clearTimeout(timer); reject(r.error ?? new Error("Armazenamento bloqueado.")); };
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("builds")) r.result.createObjectStore("builds"); };
    r.onerror = falhou; r.onblocked = () => { encerrado = true; clearTimeout(timer); reject(new Error("Armazenamento bloqueado.")); };
    r.onsuccess = () => {
      clearTimeout(timer);
      if (encerrado) { r.result.close(); return; }
      resolve(r.result);
    };
  });
}
export async function lerTela(buildId: string): Promise<RegistroTela | null> {
  const db = await abrir();
  try {
    const valor = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction("builds", "readonly"), r = tx.objectStore("builds").get(buildId);
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Falha ao ler a personalização."));
    });
    return valor === undefined ? null : validarRegistro(valor);
  } finally { db.close(); }
}
export async function guardarTela(buildId: string, registro: RegistroTela | null): Promise<void> {
  if (registro) validarRegistro(registro);
  const db = await abrir();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("builds", "readwrite"), store = tx.objectStore("builds");
      if (registro) store.put(registro, buildId); else store.delete(buildId);
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar a personalização."));
    });
  } finally { db.close(); }
}
export function mensagemPersistencia(erro: unknown) {
  return erro instanceof DOMException && erro.name === "QuotaExceededError"
    ? "Sem espaço no navegador. A tela funciona nesta visita, mas a alteração não foi salva. Remova mídias ou libere espaço."
    : "Não foi possível acessar a personalização salva. A tela funciona nesta visita; a alteração pode não persistir ao recarregar.";
}
