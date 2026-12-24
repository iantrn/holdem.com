/**
 * Lit un fichier de l'application depuis un worker. Dans WebKit, ces lectures ne passent pas par le service
 * worker : sans réseau, on cherche donc soi-même la copie gardée pour le hors-ligne.
 */
export async function appFile(url: string): Promise<Response> {
  try {
    return await fetch(url);
  } catch (e) {
    const kept =
      typeof caches === 'undefined' ? undefined : await caches.match(url, { ignoreVary: true });
    if (!kept) throw e;
    return kept;
  }
}
