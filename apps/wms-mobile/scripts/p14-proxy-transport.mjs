// Browser fetch cannot choose Accept-Encoding. The existing fixed DEV proxy
// asks for an uncompressed P14 response; it never rewrites a returned weak ETag.
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export function preserveP14StrongEtag(proxy) {
  proxy.on('proxyReq', request => {
    const method = request.method;
    const path = request.path.split('?')[0];
    const read = method === 'GET' && new RegExp('^/api/v1/mini-app/work-shifts/' + uuid + '/(?:close-check|summary|requests/' + uuid + ')$', 'i').test(path);
    const end = method === 'POST' && new RegExp('^/api/v1/mini-app/work-shifts/' + uuid + '/end$', 'i').test(path);
    if (read || end) request.setHeader('Accept-Encoding', 'identity');
  });
}
