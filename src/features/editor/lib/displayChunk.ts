// Keep one chunk in flight. A stalled body, not just the initial response,
// must be covered by the deadline. Only verified bytes reach the decoder.
async function readChunk(hash:string,signal:AbortSignal){
  const {supabase,publicConfig}=await import("@/integrations/supabase/client");
  const {data}=await supabase.auth.getSession();
  const headers=new Headers({apikey:publicConfig.supabasePublishableKey});
  if(data.session)headers.set("Authorization","Bearer "+data.session.access_token);
  return fetch("/display/"+hash+".gz",{signal,headers,cache:"no-store"});
}
export async function displayChunk(hash: string, signal: AbortSignal, timeoutMs = 45000, download?: (hash:string,signal:AbortSignal)=>Promise<Response>) {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw Error("Invalid chunk");
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const request = new AbortController();
    const abort = () => request.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    let retryable = true;
    try {
      const res = download ? await download(hash,request.signal) : await readChunk(hash,request.signal);
      if (!res.ok) {
        retryable = res.status === 408 || res.status >= 500;
        await res.body?.cancel();
        throw Error("Geometry HTTP " + res.status);
      }
      const bytes = await res.arrayBuffer();
      signal.throwIfAborted();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      signal.throwIfAborted();
      if (Array.from(digest, n => n.toString(16).padStart(2, "0")).join("") !== hash) throw Error("Checksum");
      return bytes;
    } catch (error) {
      signal.throwIfAborted();
      if (!retryable || attempt >= 2) throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
    await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
  }
}
