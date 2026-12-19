// Register immutable release versions only after licensing and device QA.
// Montanini's original static URLs deliberately remain outside this route.
const APPROVED_RELEASES = Object.freeze({});
const MIME = Object.freeze({
  'preview.webp': 'image/webp',
  'model.glb': 'model/gltf-binary',
  'model.usdz': 'model/vnd.usdz+zip'
});
const PREFIX = '/estadios-media';
const MAX_BYTES = 25 * 1024 * 1024;
const error = (status, headers={}) => new Response(null, {
  status, headers: {'Cache-Control':'no-store', ...headers}
});

function rangeSpec(range, size) {
  if (!range) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m || !(m[1] || m[2])) return false;
  const a = m[1] ? Number(m[1]) : null;
  const b = m[2] ? Number(m[2]) : null;
  if ((a !== null && !Number.isSafeInteger(a)) || (b !== null && !Number.isSafeInteger(b))) return false;
  if (a === null) return b > 0 ? {offset:Math.max(0,size-b),length:Math.min(b,size)} : false;
  if (a >= size || (b !== null && b < a)) return false;
  const end = Math.min(size-1, b ?? size-1);
  return {offset:a,length:end-a+1};
}

export async function handleStadiumMedia(request, bucket, releases=APPROVED_RELEASES) {
  const path = new URL(request.url).pathname;
  if (path !== PREFIX && !path.startsWith(PREFIX+'/')) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return error(405, {'Allow':'GET, HEAD'});
  const m = /^\/estadios-media\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(v[1-9][0-9]{0,5})\/(preview\.webp|model\.glb|model\.usdz)$/.exec(path);
  if (!m || !bucket || !Object.hasOwn(releases,m[1]) || !releases[m[1]].includes(m[2])) return error(404);
  const [,slug,version,file] = m;
  const key = `publicados/${slug}/${version}/${file}`;
  try {
    const item = await bucket.head(key);
    if (!item || !Number.isSafeInteger(item.size) || item.size < 1 || item.size > MAX_BYTES) return error(404);
    const headers = new Headers({
      'Content-Type':MIME[file], 'X-Content-Type-Options':'nosniff',
      'Accept-Ranges':'bytes', 'Cache-Control':'public, max-age=31536000, immutable',
      'ETag':item.httpEtag
    });
    const etags = request.headers.get('If-None-Match')?.split(',').map(tag=>tag.trim().replace(/^W\//,''));
    if (etags?.some(tag=>tag==='*'||tag===item.httpEtag)) return new Response(null,{status:304,headers});
    const ifRange = request.headers.get('If-Range');
    const spec = request.method === 'HEAD' || (ifRange && ifRange!==item.httpEtag)
      ? null : rangeSpec(request.headers.get('Range'),item.size);
    if (spec===false) return error(416, {'Content-Range':`bytes */${item.size}`});
    if (spec) headers.set('Content-Range',`bytes ${spec.offset}-${spec.offset+spec.length-1}/${item.size}`);
    headers.set('Content-Length',String(spec?.length ?? item.size));
    if (request.method === 'HEAD') return new Response(null,{headers});
    const result = await bucket.get(key,{...(spec ? {range:spec} : {}),onlyIf:{etagMatches:item.etag}});
    if (!result || !result.body) return error(404);
    return new Response(result.body,{status:spec ? 206 : 200,headers});
  } catch {
    return error(503);
  }
}
