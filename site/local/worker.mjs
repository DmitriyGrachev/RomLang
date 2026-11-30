// LOCAL DEVELOPMENT ONLY. Never deploy this entrypoint to a public host.
// The local launcher binds to 127.0.0.1. This wrapper supplies one local
// learning profile; it does not authenticate a real ChatGPT account.
// run-local.mjs copies this adapter beside the built index.js before launch.
const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
const authPaths = new Set(['/signin-with-chatgpt', '/signout-with-chatgpt']);

function safeReturn(value, origin) {
  if (!value?.startsWith('/') || value.startsWith('//')) return '/';
  try {
    const target = new URL(value, origin);
    // Normalisation can turn "/.//host" into "//host", which a Location header would treat as another origin.
    if (target.origin !== origin || target.pathname.startsWith('//') || authPaths.has(target.pathname)) return '/';
    return target.pathname + target.search + target.hash;
  } catch {
    return '/';
  }
}

export function prepareLocalRequest(request) {
  const url = new URL(request.url);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!localHosts.has(hostname)) {
    return new Response('This entrypoint is available only on localhost.', {
      status: 403,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  if (authPaths.has(url.pathname)) {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) {
      return new Response('Invalid request origin.', { status: 403 });
    }
    return new Response(null, {
      status: request.method === 'GET' || request.method === 'HEAD' ? 302 : 303,
      headers: {
        Location: safeReturn(url.searchParams.get('return_to'), url.origin),
        'Cache-Control': 'no-store',
      },
    });
  }

  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (name.startsWith('oai-authenticated-user-')) headers.delete(name);
  }
  headers.set('oai-authenticated-user-id', 'local_seedy');
  headers.set('oai-authenticated-user-email', 'seedy@sites.test');
  headers.set('oai-authenticated-user-full-name', 'Seedy');
  headers.set('oai-authenticated-user-full-name-encoding', 'percent-encoded-utf-8');
  // Preserve URL, method, body and Origin: the original API's same-origin
  // checks and input validation remain in force.
  return new Request(request, { headers });
}

const worker = {
  async fetch(request, env, ctx) {
    const prepared = prepareLocalRequest(request);
    if (prepared instanceof Response) return prepared;
    const { default: app } = await import('./index.js');
    return app.fetch(prepared, env, ctx);
  },
};

export default worker;
