export async function run({ shim, original, assert }) {
  let count = 0
  const factories = [shim.default, original]
  const describeError = (error) =>
    error instanceof Error ? `${error.constructor.name}: ${error.message}` : `non-Error ${typeof error === 'object' || typeof error === 'function' ? Object.prototype.toString.call(error) : String(error)}`
  const outcome = (call) => {
    try {
      return { value: call() }
    } catch (error) {
      return { error: describeError(error) }
    }
  }
  const side = (index) => (factories[index] === original ? 'original' : 'shim')
  const normResult = (r) => (r === null || r === undefined ? r : { handler: r.handler.name || '(anonymous)', params: { ...r.params }, store: r.store, searchParams: { ...r.searchParams } })
  const normRoute = (r) => (r === null ? r : { handler: r.handler.name || '(anonymous)', store: r.store, params: [...r.params] })
  const compare = (label, results, expect) => {
    results.forEach((result, index) => {
      if (expect === 'value' && 'error' in result) throw new Error(`${label}: ${side(index)} threw ${result.error}`)
      if (expect === 'error' && 'value' in result) throw new Error(`${label}: ${side(index)} returned instead of throwing`)
    })
    assert.deepEqual(results[0], results[1], label)
    count++
  }
  const outcomes = (call) => factories.map((factory) => outcome(() => call(factory)))
  const both = (label, call) => compare(label, outcomes(call), 'value')
  const bothThrow = (label, call) => compare(label, outcomes(call), 'error')
  const bothOutcome = (label, call) => compare(label, outcomes(call), 'either')
  const ASYNC_DEADLINE_MS = 5000
  const settled = (promise) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), ASYNC_DEADLINE_MS)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve({ value })
      },
      (error) => {
        clearTimeout(timer)
        resolve({ error: describeError(error) })
      }
    )
  })
  const bothAsync = async (label, call) => {
    const results = []
    for (const factory of factories) {
      const result = await settled(Promise.resolve().then(() => call(factory)))
      if (result.timedOut) throw new Error(`${label}: ${factory === original ? 'original' : 'shim'} did not settle within ${ASYNC_DEADLINE_MS} ms`)
      results.push(result)
    }
    compare(label, results, 'value')
  }
  function handlerA() {}
  function handlerB() {}
  function handlerC() {}
  function handlerD() {}

  const scenarios = [
    {
      name: 'static and parametric',
      routes: [
        ['GET', '/', handlerA, { r: 'root' }],
        ['GET', '/users', handlerB, { r: 'users' }],
        ['GET', '/users/:id', handlerC, { r: 'user' }],
        ['GET', '/users/:id/posts/:postId', handlerD, { r: 'post' }],
        ['POST', '/users', handlerA, { r: 'create' }],
        ['GET', '/user', handlerB],
        ['GET', '/usual', handlerC],
        ['GET', '/a/b/c', handlerD],
        ['GET', '/a/:b/c', handlerA],
        ['GET', '/a/:b/:c', handlerB],
        ['GET', '/a/*', handlerC],
        ['HEAD', '/users', handlerD, { r: 'head' }]
      ],
      lookups: [
        ['GET', '/'], ['GET', '/users'], ['GET', '/users/'], ['GET', '/users/42'], ['GET', '/users/42/posts/7'], ['GET', '/users/42/posts'], ['GET', '/users//profile'], ['GET', '/users/'],
        ['POST', '/users'], ['POST', '/users/42'], ['GET', '/user'], ['GET', '/usual'], ['GET', '/usu'], ['GET', '/a/b/c'], ['GET', '/a/x/c'], ['GET', '/a/x/y'], ['GET', '/a/x/y/z'], ['GET', '/a/b/c/d'], ['GET', '/a/'],
        ['GET', '/a'], ['HEAD', '/users'], ['DELETE', '/users'], ['GET', '/users?x=1&y=2&y=3'], ['GET', '/users/42?a=b'], ['GET', '/users/%E2%9C%93'], ['GET', '/users/a%2Fb'], ['GET', '/users/a%20b'], ['GET', '/users/%'],
        ['GET', '/users/%zz'], ['GET', '/USERS'], ['GET', 'http://example.com/users'], ['GET', 'http://example.com'], ['GET', 'http://example.com?x=1'], ['GET', 'https://example.com/users/1#frag'], ['GET', 'ftp://example.com/users'], ['GET', 'users'],
        ['GET', '/users/' + 'x'.repeat(100)], ['GET', '/users/' + 'x'.repeat(101)], ['GET', '/a/' + 'x'.repeat(200)], ['GET', '/users;a=b'], ['GET', '/users/1;a=b'], ['GET', '/users/caf%C3%A9'], ['GET', '/a//b/c'], ['GET', '//users'], ['GET', '/users#frag'], ['GET', '/users?']
      ]
    },
    {
      name: 'regex, multi-param and suffix nodes',
      routes: [
        ['GET', '/items/:id(\\d+)', handlerA, 'num'],
        ['GET', '/items/:slug', handlerB, 'slug'],
        ['GET', '/files/:name.:ext', handlerC, 'file'],
        ['GET', '/files/:name', handlerD, 'plainfile'],
        ['GET', '/range/:from-:to', handlerA, 'range'],
        ['GET', '/date/:year(\\d{4})-:month(\\d{2})-:day(\\d{2})', handlerB, 'date'],
        ['GET', '/pre:id', handlerC, 'prefixed'],
        ['GET', '/hex/:h([a-f0-9]+)$', handlerD, 'hex'],
        ['GET', '/anchored/:x(^\\d+$)', handlerA, 'anchored'],
        ['GET', '/mixed/:a(\\d+)-:b', handlerB, 'mixed'],
        ['GET', '/suffix/:a.json', handlerC, 'json'],
        ['GET', '/suffix/:a.xml', handlerD, 'xml'],
        ['GET', '/suffix/:a.tar.gz', handlerA, 'targz'],
        ['GET', '/dotted/:a.:b.:c', handlerB, 'dotted'],
        ['GET', '/escaped/::literal', handlerC, 'colon'],
        ['GET', '/escaped/:x::y', handlerD, 'paramcolon'],
        ['GET', '/percent/%', handlerA, 'percent'],
        ['GET', '/percent/%25', handlerB, 'percent25'],
        ['GET', '/group/:g((?:a|b)+)', handlerC, 'group']
      ],
      lookups: [
        ['GET', '/items/42'], ['GET', '/items/abc'], ['GET', '/items/42abc'], ['GET', '/items/'], ['GET', '/files/readme.md'], ['GET', '/files/readme'], ['GET', '/files/a.b.c'], ['GET', '/files/.md'], ['GET', '/files/readme.'],
        ['GET', '/range/1-9'], ['GET', '/range/1-2-3'], ['GET', '/range/-'], ['GET', '/range/a'], ['GET', '/date/2024-01-31'], ['GET', '/date/2024-1-31'], ['GET', '/date/20240131'], ['GET', '/pre123'], ['GET', '/pre'],
        ['GET', '/hex/deadbeef'], ['GET', '/hex/xyz'], ['GET', '/anchored/123'], ['GET', '/anchored/12a'], ['GET', '/mixed/12-ab'], ['GET', '/mixed/ab-12'], ['GET', '/mixed/12-a-b'], ['GET', '/suffix/a.json'], ['GET', '/suffix/a.xml'],
        ['GET', '/suffix/a.tar.gz'], ['GET', '/suffix/a.b.json'], ['GET', '/suffix/a.gz'], ['GET', '/dotted/a.b.c'], ['GET', '/dotted/a.b'], ['GET', '/dotted/a.b.c.d'], ['GET', '/escaped/:literal'], ['GET', '/escaped/x:y'], ['GET', '/escaped/x'],
        ['GET', '/escaped/%3Aliteral'], ['GET', '/percent/%'], ['GET', '/percent/%25'], ['GET', '/percent/%2525'], ['GET', '/group/abab'], ['GET', '/group/abc'], ['GET', '/items/%31%32'], ['GET', '/files/a%2Eb'], ['GET', '/range/1%2D2'],
        ['GET', '/items/' + '1'.repeat(101)], ['GET', '/files/' + 'a'.repeat(101) + '.md'], ['GET', '/range/' + 'a'.repeat(60) + '-' + 'b'.repeat(60)]
      ]
    },
    {
      name: 'wildcard and root wildcard',
      routes: [
        ['GET', '*', handlerA, 'all'],
        ['GET', '/static/*', handlerB, 'static'],
        ['GET', '/static/index.html', handlerC, 'index'],
        ['GET', '/static/:file.css', handlerD, 'css'],
        ['POST', '/*', handlerA, 'postall'],
        ['GET', '/deep/:a/*', handlerB, 'deep']
      ],
      lookups: [['GET', '/'], ['GET', '/anything/at/all'], ['GET', '/static/'], ['GET', '/static/a/b.js'], ['GET', '/static/index.html'], ['GET', '/static/site.css'], ['GET', '/static/a/site.css'], ['POST', '/'], ['POST', '/x'], ['GET', '/deep/1/2/3'], ['GET', '/deep/1/'], ['GET', '/deep/1'], ['GET', '/static/%E2%9C%93/x'], ['GET', 'http://h/static/x']]
    },
    {
      name: 'optional parameters',
      routes: [
        ['GET', '/opt/:a?', handlerA, 'opt'],
        ['GET', '/opt2/:a/:b?', handlerB, 'opt2'],
        ['GET', '/:root?', handlerC, 'rootopt'],
        ['GET', '/trail/:a?/', handlerD, 'trail']
      ],
      lookups: [['GET', '/opt'], ['GET', '/opt/'], ['GET', '/opt/x'], ['GET', '/opt2/1'], ['GET', '/opt2/1/2'], ['GET', '/opt2/1/'], ['GET', '/'], ['GET', '/x'], ['GET', '/trail'], ['GET', '/trail/'], ['GET', '/trail/x'], ['GET', '/trail/x/']]
    }
  ]

  const register = (router, routes) => {
    for (const [method, path, handler, store] of routes) {
      if (store === undefined) router.on(method, path, handler)
      else router.on(method, path, handler, store)
    }
  }

  const optionSets = [
    {}, { ignoreTrailingSlash: true }, { ignoreDuplicateSlashes: true }, { ignoreTrailingSlash: true, ignoreDuplicateSlashes: true }, { caseSensitive: false }, { maxParamLength: 5 }, { maxParamLength: 5, onMaxParamLength: function tooLong() {} },
    { onBadUrl: function badUrl() {} }, { useSemicolonDelimiter: true }, { querystringParser: function custom(q) { return { raw: q } } }, { allowUnsafeRegex: true }
  ]
  for (const scenario of scenarios) {
    for (const options of optionSets) {
      const label = `${scenario.name} ${JSON.stringify(Object.keys(options))}`
      both(`${label}: registration`, (factory) => {
        const router = factory(options)
        register(router, scenario.routes)
        return router.routes.map((r) => ({ method: r.method, path: r.path, pattern: r.pattern, params: r.params, constraints: r.opts.constraints ?? null, store: r.store }))
      })
      for (const [method, url] of scenario.lookups) {
        both(`${label}: find(${method} ${url})`, (factory) => {
          const router = factory(options)
          register(router, scenario.routes)
          return normResult(router.find(method, url))
        })
      }
      both(`${label}: prettyPrint`, (factory) => {
        const router = factory(options)
        register(router, scenario.routes)
        return [router.prettyPrint(), router.prettyPrint({ commonPrefix: false }), router.prettyPrint({ method: 'GET' }), router.prettyPrint({ method: 'POST', commonPrefix: false }), router.prettyPrint({ method: 'PATCH' })]
      })
      both(`${label}: findRoute/hasRoute`, (factory) => {
        const router = factory(options)
        register(router, scenario.routes)
        return scenario.routes.map(([method, path]) => [
          normRoute(router.findRoute(method, path)),
          router.hasRoute(method, path),
          outcome(() => router.hasRoute(method, path + '/x')),
          router.hasRoute('PUT', path)
        ])
      })
      both(`${label}: off each then find`, (factory) => {
        const out = []
        for (const [method, path] of scenario.routes) {
          const router = factory(options)
          register(router, scenario.routes)
          router.off(method, path)
          out.push(router.routes.map((r) => r.pattern), scenario.lookups.map(([m, u]) => normResult(router.find(m, u))))
        }
        return out
      })
    }
  }

  both('NaN constraint value matches, deduplicates and removes as upstream', (factory) => {
    const tier = {
      name: 'tier',
      storage() {
        const values = new Map()
        return { get: (value) => values.get(value) ?? null, set: (value, store) => values.set(value, store) }
      },
      deriveConstraint: (req) => Number(req.headers['x-tier']),
      mustMatchWhenDerived: false
    }
    const router = factory({ constraints: { tier } })
    router.on('GET', '/t', { constraints: { tier: NaN } }, handlerA)
    const found = () => router.find('GET', '/t', { tier: NaN })?.handler.name ?? null
    const routed = () => router.findRoute('GET', '/t', { tier: NaN })?.handler.name ?? null
    const before = { found: found(), routed: routed(), has: router.hasRoute('GET', '/t', { tier: NaN }) }
    const duplicate = outcome(() => router.on('GET', '/t', { constraints: { tier: NaN } }, handlerB))
    router.off('GET', '/t', { tier: NaN })
    return { before, duplicate, after: { found: found(), routed: routed(), routes: router.routes.length } }
  })
  both('omitted store stays undefined in route records and null in dispatch', (factory) => {
    const router = factory()
    router.get('/omitted', handlerA)
    router.get('/explicit-null', handlerB, null)
    router.on('GET', '/opts-omitted', {}, handlerC)
    return ['/omitted', '/explicit-null', '/opts-omitted'].map((path) => ({
      record: router.routes.find((route) => route.path === path).store,
      findRoute: router.findRoute('GET', path).store,
      find: router.find('GET', path).store
    }))
  })
  for (const option of ['defaultRoute', 'onBadUrl', 'buildPrettyMeta', 'querystringParser']) {
    bothThrow(`${option} must be a function when truthy`, (factory) => factory({ [option]: 'custom' }))
    for (const value of [undefined, null, false, 0, '']) {
      both(`${option} ${String(value)} keeps the default`, (factory) => {
        const router = factory({ [option]: value })
        router.on('GET', '/a', handlerA)
        return { found: router.find('GET', '/a?x=1').searchParams.x, pretty: router.prettyPrint({ includeMeta: true }) }
      })
    }
  }
  both('onBadUrl result', (factory) => {
    const router = factory({ onBadUrl: function badUrl() {} })
    router.on('GET', '/a/:b', handlerA)
    const r = router.find('GET', '/a/%zz')
    return r && { handler: typeof r.handler, params: { ...r.params }, store: r.store, hasSearchParams: 'searchParams' in r, searchParams: { ...r.searchParams } }
  })
  both('onMaxParamLength result', (factory) => {
    const router = factory({ maxParamLength: 3, onMaxParamLength: function tooLong() {} })
    router.on('GET', '/a/:b', handlerA, { s: 1 })
    router.on('GET', '/a/:b(\\d+)', handlerB, { s: 2 })
    router.on('GET', '/c/:d-:e', handlerC, { s: 3 })
    return ['/a/xxxx', '/a/1234', '/a/xx', '/c/xxxx-y', '/c/x-y'].map((p) => {
      const r = router.find('GET', p)
      return r && { handler: typeof r.handler, params: { ...r.params }, store: r.store, hasSearchParams: 'searchParams' in r, searchParams: { ...r.searchParams } }
    })
  })
  both('matched result without a query keeps an empty searchParams', (factory) => {
    const router = factory()
    router.on('GET', '/a/:b', handlerA)
    const r = router.find('GET', '/a/x')
    return { hasSearchParams: 'searchParams' in r, own: Object.getOwnPropertyNames(r.searchParams), prototype: Object.getPrototypeOf(r.searchParams) === Object.prototype }
  })

  const statics = (factory) => (factory === original ? original : shim)
  for (const p of ['/', '/a//b', '//', '/a/', '/a/b/', 'a/', '/a%2Fb', '/a%20b', '/a;b', '/caf%C3%A9', '/%', '/a///b//c/']) {
    bothOutcome(`sanitizeUrlPath(${p})`, (factory) => statics(factory).sanitizeUrlPath(p))
    bothOutcome(`sanitizeUrlPath(${p}, useSemicolonDelimiter)`, (factory) => statics(factory).sanitizeUrlPath(p, true))
    both(`removeDuplicateSlashes(${p})`, (factory) => statics(factory).removeDuplicateSlashes(p))
    both(`trimLastSlash(${p})`, (factory) => statics(factory).trimLastSlash(p))
  }

  const badRegistrations = [
    ['GET', ''], ['GET', 'users'], ['FETCH', '/a'], ['GET', '/a/*/b'], ['GET', '/a/:b?/c'], ['GET', '/a/:b(\\d+'], ['GET', '/a/:b((a+)+)'], ['GET', '/a/:b((a+)+)', { allowUnsafeRegex: true }], [['GET', 'POST'], '/ok'], [['GET', 'NOPE'], '/a'],
    ['GET', '/a', { constraints: 'x' }], ['GET', '/a', { constraints: { version: 1 } }], ['GET', '/a', { constraints: { host: 1 } }], ['GET', '/a', { constraints: { unknown: 'x' } }], ['GET', '/a', { constraints: { version: undefined } }], ['GET', '/a', { constraints: { version: 'x.y' } }], ['GET', '/a', { constraints: { host: /x/g } }]
  ]
  for (const [method, path, optsOrConfig] of badRegistrations) {
    bothOutcome(`on(${JSON.stringify(method)}, ${JSON.stringify(path)}, ${JSON.stringify(optsOrConfig)})`, (factory) => {
      const config = optsOrConfig && 'allowUnsafeRegex' in optsOrConfig ? optsOrConfig : {}
      const opts = optsOrConfig && 'constraints' in optsOrConfig ? optsOrConfig : null
      const router = factory(config)
      if (opts) router.on(method, path, opts, handlerA)
      else router.on(method, path, handlerA)
      return router.routes.map((r) => [r.method, r.pattern])
    })
  }
  bothThrow('handler not a function', (factory) => factory().on('GET', '/a', {}, 'nope'))
  bothThrow('handler not a function (3 args)', (factory) => factory().on('GET', '/a', 'nope'))
  bothThrow('duplicate route', (factory) => {
    const router = factory()
    router.on('GET', '/a/:b', handlerA)
    router.on('GET', '/a/:c', handlerB)
  })
  bothThrow('duplicate route with constraints', (factory) => {
    const router = factory()
    router.on('GET', '/a', { constraints: { host: 'x', version: '1.0.0' } }, handlerA)
    router.on('GET', '/a', { constraints: { version: '1.0.0', host: 'x' } }, handlerB)
  })
  bothThrow('duplicate route with regex constraint', (factory) => {
    const router = factory()
    router.on('GET', '/a', { constraints: { host: /x/ } }, handlerA)
    router.on('GET', '/a', { constraints: { host: /x/ } }, handlerB)
  })
  both('same path different constraints is fine', (factory) => {
    const router = factory()
    router.on('GET', '/a', { constraints: { host: 'x' } }, handlerA)
    router.on('GET', '/a', { constraints: { host: 'y' } }, handlerB)
    router.on('GET', '/a', handlerC)
    return router.routes.length
  })
  bothThrow('31 handler limit', (factory) => {
    const router = factory()
    for (let i = 0; i < 32; i++) router.on('GET', '/a', { constraints: { host: `h${i}` } }, handlerA, i)
  })
  both('31 handler limit reached exactly', (factory) => {
    const router = factory()
    for (let i = 0; i < 31; i++) router.on('GET', '/a', { constraints: { host: `h${i}` } }, handlerA, i)
    return ['h0', 'h15', 'h30', 'h31'].map((host) => normResult(router.find('GET', '/a', { host })))
  })
  bothThrow('off validation', (factory) => factory().off('GET', 'nope'))
  bothThrow('off constraints validation', (factory) => factory().off('GET', '/a', []))
  bothThrow('off unknown method', (factory) => factory().off('NOPE', '/a'))
  both('off with optional param', (factory) => {
    const router = factory()
    router.on('GET', '/a/:b?', handlerA)
    router.off('GET', '/a/:b?')
    return router.routes.length
  })
  both('off with constraints only removes that one', (factory) => {
    const router = factory()
    router.on('GET', '/a', { constraints: { host: 'x' } }, handlerA, 1)
    router.on('GET', '/a', { constraints: { host: 'y' } }, handlerB, 2)
    router.on('GET', '/a', handlerC, 3)
    router.off('GET', '/a', { host: 'x' })
    const withY = router.routes.map((r) => r.store)
    router.off('GET', '/a')
    return [withY, router.routes.length]
  })
  both('off array of methods and ignoreTrailingSlash', (factory) => {
    const router = factory({ ignoreTrailingSlash: true })
    router.on(['GET', 'POST'], '/a/', handlerA)
    router.on('PUT', '/a', handlerB)
    router.off(['GET', 'PUT'], '/a')
    return router.routes.map((r) => [r.method, r.path, r.pattern])
  })
  both('reset', (factory) => {
    const router = factory()
    router.on('GET', '/a', handlerA)
    router.reset()
    return [router.routes.length, router.find('GET', '/a'), router.prettyPrint()]
  })

  const constrained = (factory, config = {}) => {
    const router = factory(config)
    router.on('GET', '/v', { constraints: { version: '1.0.0' } }, handlerA, 'v1.0.0')
    router.on('GET', '/v', { constraints: { version: '1.2.0' } }, handlerB, 'v1.2.0')
    router.on('GET', '/v', { constraints: { version: '1.2.3' } }, handlerC, 'v1.2.3')
    router.on('GET', '/v', { constraints: { version: '2.0.0' } }, handlerD, 'v2.0.0')
    router.on('GET', '/v', { constraints: { version: '2.1.0' } }, handlerA, 'v2.1.0')
    router.on('GET', '/v', { constraints: { version: '10.0.0' } }, handlerB, 'v10')
    router.on('GET', '/h', { constraints: { host: 'fastify.dev' } }, handlerA, 'dev')
    router.on('GET', '/h', { constraints: { host: 'fastify.io' } }, handlerB, 'io')
    router.on('GET', '/h', { constraints: { host: /.+\.example\.com$/ } }, handlerC, 'regex')
    router.on('GET', '/h', handlerD, 'nohost')
    router.on('GET', '/hv', { constraints: { host: 'fastify.dev', version: '1.0.0' } }, handlerA, 'dev1')
    router.on('GET', '/hv', { constraints: { host: 'fastify.dev', version: '2.0.0' } }, handlerB, 'dev2')
    router.on('GET', '/hv', { constraints: { host: 'fastify.io' } }, handlerC, 'io')
    router.on('GET', '/hv', { constraints: { version: '3.0.0' } }, handlerD, 'v3')
    router.on('GET', '/plain', handlerA, 'plain')
    router.on('GET', '/onlyv', { constraints: { version: '1.0.0' } }, handlerA, 'onlyv')
    router.on('GET', '/p/:x', { constraints: { host: 'a' } }, handlerA, 'pa')
    router.on('GET', '/p/:x', { constraints: { host: 'b' } }, handlerB, 'pb')
    router.on('GET', '/p/:x(\\d+)', handlerC, 'pnum')
    router.on('GET', '/p/*', handlerD, 'pwild')
    return router
  }
  const versions = [undefined, '1.0.0', '1.2.0', '1.2.3', '1.2.x', '1.x', 'x', '*', '1.x.x', '2.x', '2.1.x', '10.x', '3.0.0', '1.2.4', '0.0.0', 'x.x', 'x.x.x', '1.2', '1', '2.0.x', 'junk']
  const hosts = [undefined, 'fastify.dev', 'fastify.io', 'a.example.com', 'b.example.com', 'example.com', 'other', 'a', 'b', '']
  for (const version of versions) {
    for (const host of hosts) {
      const derived = {}
      if (version !== undefined) derived.version = version
      if (host !== undefined) derived.host = host
      both(`constraints ${JSON.stringify(derived)}`, (factory) => {
        const router = constrained(factory)
        return ['/v', '/h', '/hv', '/plain', '/onlyv', '/p/12', '/p/ab', '/p/a/b'].map((p) => normResult(router.find('GET', p, derived)))
      })
    }
  }
  both('constraints with undefined object', (factory) => {
    const router = constrained(factory)
    return ['/v', '/h', '/plain'].map((p) => normResult(router.find('GET', p)))
  })
  both('constrained prettyPrint', (factory) => {
    const router = constrained(factory)
    return [router.prettyPrint(), router.prettyPrint({ method: 'GET' }), router.prettyPrint({ commonPrefix: false })]
  })
  both('constrained findRoute', (factory) => {
    const router = constrained(factory)
    return [
      normRoute(router.findRoute('GET', '/v', { version: '1.2.0' })), normRoute(router.findRoute('GET', '/v')), normRoute(router.findRoute('GET', '/h', { host: /.+\.example\.com$/ })), normRoute(router.findRoute('GET', '/h')),
      router.hasRoute('GET', '/hv', { version: '1.0.0', host: 'fastify.dev' }), router.hasRoute('GET', '/hv', { host: 'fastify.dev', version: '1.0.0' }), router.hasRoute('GET', '/hv', { host: 'fastify.dev' }), router.hasRoute('GET', '/p/:y(\\d+)'), router.hasRoute('GET', '/p/:x(\\d+)')
    ]
  })
  both('constrained off', (factory) => {
    const router = constrained(factory)
    router.off('GET', '/v', { version: '1.2.0' })
    router.off('GET', '/h')
    return [router.routes.map((r) => r.store), normResult(router.find('GET', '/v', { version: '1.2.x' })), normResult(router.find('GET', '/h', { host: 'fastify.dev' }))]
  })
  both('version store maxima', (factory) => {
    const router = factory()
    router.on('GET', '/v', { constraints: { version: '2.0.0' } }, handlerA, 'v2')
    router.on('GET', '/v', { constraints: { version: '1.0.0' } }, handlerB, 'v1')
    router.on('GET', '/v', { constraints: { version: '1.5.0' } }, handlerC, 'v1.5')
    router.on('GET', '/v', { constraints: { version: '1.5' } }, handlerD, 'v1.5short')
    return ['x', '1.x', '1.5.x', '1.0.x', '2.x', '1.5.0', '1.5'].map((version) => normResult(router.find('GET', '/v', { version })))
  })

  const makeStorage = () => {
    const store = new Map()
    return { get: (v) => store.get(v) || null, set: (v, h) => store.set(v, h) }
  }
  const secretSync = { name: 'secret', storage: makeStorage, deriveConstraint: (req) => req.headers['x-secret'], validate(v) { if (typeof v !== 'string') throw new Error('secret must be a string') } }
  const mustSync = { name: 'tenant', mustMatchWhenDerived: true, storage: makeStorage, deriveConstraint: (req) => req.headers['x-tenant'] }
  const asyncStrategy = () => ({ name: 'async', storage: makeStorage, deriveConstraint: (req, _ctx, done) => setTimeout(() => (req.headers['x-fail'] ? done(new Error('boom')) : done(null, req.headers['x-async'])), 1) })
  const custom = (factory, useAsync) => {
    const constraints = { secret: secretSync, tenant: mustSync }
    if (useAsync) constraints.async = asyncStrategy(factory)
    const router = factory({ constraints })
    router.on('GET', '/s', { constraints: { secret: 'alpha' } }, handlerA, 'alpha')
    router.on('GET', '/s', { constraints: { secret: 'beta' } }, handlerB, 'beta')
    router.on('GET', '/s', handlerC, 'open')
    router.on('GET', '/t', { constraints: { tenant: 'acme' } }, handlerA, 'acme')
    router.on('GET', '/t', handlerB, 'notenant')
    router.on('GET', '/st', { constraints: { secret: 'alpha', tenant: 'acme' } }, handlerA, 'alpha-acme')
    router.on('GET', '/st', { constraints: { secret: 'alpha' } }, handlerB, 'alpha-any')
    router.on('GET', '/st', { constraints: { host: 'h', secret: 'beta', version: '1.0.0' } }, handlerC, 'everything')
    if (useAsync) router.on('GET', '/a', { constraints: { async: 'yes' } }, handlerA, 'async-yes')
    if (useAsync) router.on('GET', '/a', handlerB, 'async-no')
    return router
  }
  const derivedSets = [{}, { secret: 'alpha' }, { secret: 'beta' }, { secret: 'gamma' }, { tenant: 'acme' }, { tenant: 'other' }, { secret: 'alpha', tenant: 'acme' }, { secret: 'alpha', tenant: 'other' }, { secret: 'beta', host: 'h', version: '1.0.0' }, { secret: 'beta', host: 'h', version: '1.x' }, { secret: 'beta', host: 'x', version: '1.0.0' }]
  for (const derived of derivedSets) {
    both(`custom constraints ${JSON.stringify(derived)}`, (factory) => {
      const router = custom(factory, false)
      return ['/s', '/t', '/st'].map((p) => normResult(router.find('GET', p, derived)))
    })
  }
  bothThrow('custom strategy validate', (factory) => custom(factory, false).on('GET', '/x', { constraints: { secret: 1 } }, handlerA))
  both('custom strategy registration errors', (factory) => {
    const errors = []
    const attempts = [{}, { name: '' }, { name: 'x' }, { name: 'x', storage: makeStorage }, { name: 'secret', storage: makeStorage, deriveConstraint: () => 'x' }, { name: 'version', storage: makeStorage, deriveConstraint: () => 'x' }, { name: 'host', storage: makeStorage, deriveConstraint: () => 'x' }]
    for (const attempt of attempts) {
      const router = custom(factory, false)
      router.on('GET', '/usesversion', { constraints: { version: '1.0.0' } }, handlerA)
      errors.push(outcome(() => router.addConstraintStrategy(attempt)))
    }
    return errors
  })
  both('custom host strategy before use is fine', (factory) => {
    const router = factory()
    router.addConstraintStrategy({ name: 'host', storage: makeStorage, deriveConstraint: (req) => req.headers['x-host'] })
    router.on('GET', '/h', { constraints: { host: 'custom' } }, handlerA, 'custom')
    return [router.hasConstraintStrategy('host'), router.hasConstraintStrategy('version'), router.hasConstraintStrategy('nope'), normResult(router.find('GET', '/h', { host: 'custom' })), router.prettyPrint()]
  })
  both('hasConstraintStrategy', (factory) => {
    const router = custom(factory, false)
    return ['secret', 'tenant', 'version', 'host', 'async', 'nope'].map((n) => router.hasConstraintStrategy(n))
  })
  both('addConstraintStrategy after routes rebuilds', (factory) => {
    const router = factory()
    router.on('GET', '/a', handlerA, 'plain')
    router.addConstraintStrategy(secretSync)
    router.on('GET', '/a', { constraints: { secret: 'alpha' } }, handlerB, 'alpha')
    return [normResult(router.find('GET', '/a', { secret: 'alpha' })), normResult(router.find('GET', '/a', {})), normResult(router.find('GET', '/a'))]
  })
  both('custom prettyPrint', (factory) => {
    const router = custom(factory, false)
    return [router.prettyPrint(), router.prettyPrint({ commonPrefix: false }), router.prettyPrint({ method: 'GET' })]
  })

  const makeReq = (method, url, headers = {}) => ({ method, url, headers })
  const makeRes = () => ({ statusCode: 200, ended: false, end() { this.ended = true } })
  const cloneReq = (req) => ({ ...req, headers: Object.fromEntries(Object.entries(req.headers).map(([name, value]) => [name, Array.isArray(value) ? [...value] : value])) })
  both('null from a synchronous custom strategy selects the null-constrained route', (factory) => {
    const tier = {
      name: 'tier',
      storage() {
        const values = new Map()
        return { get: (value) => values.get(value) ?? null, set: (value, store) => values.set(value, store) }
      },
      deriveConstraint: () => null,
      mustMatchWhenDerived: false
    }
    const router = factory({ constraints: { tier } })
    const seen = []
    router.on('GET', '/n', { constraints: { tier: null } }, function nullTier() { seen.push('nullTier') })
    router.on('GET', '/n', function unconstrained() { seen.push('unconstrained') })
    router.lookup(makeReq('GET', '/n'), makeRes())
    return seen
  })
  const recording = (factory, useAsync) => {
    const calls = []
    const rec = (name) => {
      const fn = function (req, res, params, store, searchParams) {
        calls.push({ name, url: req.url, params: { ...params }, store, searchParams: { ...searchParams } })
      }
      Object.defineProperty(fn, 'name', { value: name })
      return fn
    }
    const router = factory({ constraints: useAsync ? { async: asyncStrategy(factory) } : {}, defaultRoute: (req, res) => { calls.push({ name: 'default', url: req.url }); res.statusCode = 404 } })
    router.on('GET', '/a/:id', rec('a'), 'storeA')
    router.on('GET', '/v', { constraints: { version: '1.0.0' } }, rec('v1'), 'v1')
    router.on('GET', '/v', { constraints: { version: '2.0.0' } }, rec('v2'), 'v2')
    router.on('GET', '/h', { constraints: { host: 'fastify.dev' } }, rec('hdev'), 'hdev')
    router.on('GET', '/h', rec('hany'), 'hany')
    router.on('GET', '/plain', rec('plain'))
    if (useAsync) router.on('GET', '/as', { constraints: { async: 'yes' } }, rec('as-yes'), 'yes')
    if (useAsync) router.on('GET', '/as', rec('as-no'), 'no')
    return { router, calls }
  }
  const requests = [
    makeReq('GET', '/a/1?x=1'), makeReq('GET', '/plain'), makeReq('GET', '/missing'), makeReq('POST', '/plain'), makeReq('GET', '/v', { 'accept-version': '1.x' }), makeReq('GET', '/v', { 'accept-version': '2.0.0' }), makeReq('GET', '/v'),
    makeReq('GET', '/v', { 'accept-version': '3.0.0' }), makeReq('GET', '/h', { host: 'fastify.dev' }), makeReq('GET', '/h', { host: 'other' }), makeReq('GET', '/h'), makeReq('GET', '/h', { ':authority': 'fastify.dev' }), makeReq('GET', '/a/%zz'), makeReq(undefined, '/plain'), makeReq('GET', 'http://fastify.dev/plain')
  ]
  for (const req of requests) {
    both(`lookup ${req.method} ${req.url} ${JSON.stringify(req.headers)}`, (factory) => {
      const { router, calls } = recording(factory, false)
      const res = makeRes()
      router.lookup(cloneReq(req), res)
      return { calls, statusCode: res.statusCode, ended: res.ended }
    })
  }
  both('lookup without defaultRoute ends with 404', (factory) => {
    const router = factory()
    const res = makeRes()
    router.lookup(makeReq('GET', '/nope'), res)
    return { statusCode: res.statusCode, ended: res.ended }
  })
  both('lookup with onBadUrl', (factory) => {
    const seen = []
    const router = factory({ onBadUrl: (path, req, res) => { seen.push(path); res.statusCode = 400 } })
    router.on('GET', '/a/:id', handlerA)
    const res = makeRes()
    router.lookup(makeReq('GET', '/a/%zz'), res)
    router.lookup(makeReq('GET', 'nope'), res)
    return { seen, statusCode: res.statusCode }
  })
  both('rejected 32nd constrained route stays registered as upstream', (factory) => {
    const router = factory()
    router.on('GET', '/other', handlerA)
    const errors = []
    for (let i = 0; i < 32; i++) {
      try {
        router.on('GET', '/x', { constraints: { version: `${i}.0.0` } }, handlerB)
      } catch (error) {
        errors.push(`${i}: ${error.message}`)
      }
    }
    const state = () => ({ routes: router.routes.length, hasRoute: router.hasRoute('GET', '/x', { version: '31.0.0' }), findRoute: router.findRoute('GET', '/x', { version: '31.0.0' }) !== null })
    const before = state()
    let off = 'ok'
    try {
      router.off('GET', '/other')
    } catch (error) {
      off = error.message
    }
    return { errors, before, off, after: state(), firstVersion: router.find('GET', '/x', { version: '0.0.0' }) !== null }
  })
  both('rejected 32nd route with a new constraint name keeps the accepted handlers', (factory) =>
    [
      [(i) => ({ version: `${i}.0.0` }), { host: 'h' }, { version: '0.0.0' }],
      [(i) => ({ host: `h${i}` }), { version: '1.0.0' }, { host: 'h0' }]
    ].map(([accepted, rejected, lookup]) => {
      const router = factory()
      for (let i = 0; i < 31; i++) router.on('GET', '/x', { constraints: accepted(i) }, handlerB)
      let error = null
      try {
        router.on('GET', '/x', { constraints: rejected }, handlerA)
      } catch (caught) {
        error = caught.message
      }
      return { error, found: router.find('GET', '/x', lookup)?.handler === handlerB }
    })
  )
  both('failed constraint compilation keeps the previous matcher', (factory) =>
    [
      ['version', 'invalid', {}, { version: '1.0.0' }],
      ['version', 'invalid', { host: 'h' }, { version: '1.0.0', host: 'h' }]
    ].map(([name, badValue, accepted, lookup]) => {
      const router = factory()
      router.on('GET', '/v', handlerA)
      router.on('GET', '/v', { constraints: { version: '1.0.0', ...accepted } }, handlerB)
      let error = null
      try {
        router.on('GET', '/v', { constraints: { [name]: badValue } }, handlerC)
      } catch (caught) {
        error = caught.message
      }
      const handlerName = (r) => (r === null ? null : r.handler.name)
      return {
        error,
        plain: handlerName(router.find('GET', '/v')),
        undefinedVersion: handlerName(router.find('GET', '/v', { version: undefined })),
        derivedNothing: handlerName(router.find('GET', '/v', {})),
        otherVersion: handlerName(router.find('GET', '/v', { version: '2.0.0' })),
        constrained: handlerName(router.find('GET', '/v', lookup)),
        routes: router.routes.length
      }
    })
  )
  both('searchParams dictionary behaviour', (factory) => {
    const router = factory()
    router.on('GET', '/a', handlerA)
    return ['/a?x=1', '/a?__proto__=1&y=2', '/a?constructor=c', '/a', '/a?'].map((url) => {
      const { searchParams } = router.find('GET', url)
      return {
        own: Object.getOwnPropertyNames(searchParams).map((key) => [key, Object.getOwnPropertyDescriptor(searchParams, key).value]),
        inherited: ['constructor', 'toString', 'hasOwnProperty', '__proto__'].map((key) => typeof searchParams[key]),
        json: JSON.stringify(searchParams)
      }
    })
  })
  both('params dictionary behaviour', (factory) => {
    const router = factory()
    router.on('GET', '/a/:id', handlerA)
    router.on('GET', '/b/:constructor', handlerB)
    router.on('GET', '/c/:__proto__', handlerC)
    router.on('GET', '/d/:toString/:hasOwnProperty', handlerD)
    return ['/a/1', '/b/x', '/c/y', '/d/p/q'].map((url) => {
      const { params } = router.find('GET', url)
      return {
        own: Object.getOwnPropertyNames(params).map((key) => [key, Object.getOwnPropertyDescriptor(params, key).value]),
        inherited: ['constructor', 'toString', 'hasOwnProperty', '__proto__'].map((key) => typeof params[key]),
        json: JSON.stringify(params)
      }
    })
  })
  both('lookup returns the onBadUrl and onMaxParamLength results', (factory) => {
    const router = factory({
      maxParamLength: 2,
      onBadUrl: (path, req, res) => { res.statusCode = 400; return `bad:${path}` },
      onMaxParamLength: (path, req, res) => { res.statusCode = 414; return `long:${path}` }
    })
    router.on('GET', '/a/:id', handlerA)
    const res = makeRes()
    return [router.lookup(makeReq('GET', '/a/%zz'), res), router.lookup(makeReq('GET', '/a/xyz'), res), res.statusCode]
  })
  await bothAsync('callback lookup passes the onBadUrl and onMaxParamLength results', async (factory) => {
    const router = factory({
      maxParamLength: 2,
      onBadUrl: (path) => `bad:${path}`,
      onMaxParamLength: (path) => `long:${path}`
    })
    router.on('GET', '/a/:id', handlerA)
    const viaDone = (url) => new Promise((resolve) => router.lookup(makeReq('GET', url), makeRes(), (error, result) => resolve([error, result])))
    return [await viaDone('/a/%zz'), await viaDone('/a/xyz')]
  })
  both('prettyPrint passes each route its own method in the merged tree', (factory) => {
    const router = factory({ buildPrettyMeta: (route) => ({ method: route.method }) })
    router.on('GET', '/docs', handlerA)
    router.on('POST', '/docs', handlerB)
    return [router.prettyPrint({ includeMeta: true }), router.prettyPrint({ method: 'GET', includeMeta: true })]
  })
  both('verb shorthands with route options', (factory) => {
    const router = factory()
    router.get('/c', { constraints: { version: '1.0.0' } }, handlerA)
    router.post('/c', { constraints: { version: '1.0.0' } }, handlerB, 'dropped')
    router.all('/d', {}, handlerC)
    router.get('/e', handlerD, 'kept')
    return [
      normResult(router.find('GET', '/c', { version: '1.x' })),
      normResult(router.find('GET', '/c')),
      normResult(router.find('POST', '/c', { version: '1.0.0' })),
      normResult(router.find('PATCH', '/d')),
      normResult(router.find('GET', '/e'))
    ]
  })
  both('lookup with onMaxParamLength', (factory) => {
    const seen = []
    const router = factory({ maxParamLength: 2, onMaxParamLength: (path, req, res) => { seen.push(path); res.statusCode = 414 } })
    router.on('GET', '/a/:id', handlerA)
    const res = makeRes()
    router.lookup(makeReq('GET', '/a/xyz'), res)
    return { seen, statusCode: res.statusCode }
  })
  for (const req of [makeReq('GET', '/as', { 'x-async': 'yes' }), makeReq('GET', '/as', { 'x-async': 'no' }), makeReq('GET', '/as'), makeReq('GET', '/plain'), makeReq('GET', '/v', { 'accept-version': '1.0.0' }), makeReq('GET', '/as', { 'x-fail': '1' }), makeReq('GET', '/missing')]) {
    await bothAsync(`async lookup ${req.url} ${JSON.stringify(req.headers)}`, async (factory) => {
      const { router, calls } = recording(factory, true)
      const res = makeRes()
      const err = await new Promise((resolve) => router.lookup(cloneReq(req), res, (e) => resolve(e ? `${e.constructor.name}: ${e.message}` : null)))
      return { err, calls, statusCode: res.statusCode }
    })
  }
  both('async strategy find without derived', (factory) => {
    const { router } = recording(factory, true)
    return [normResult(router.find('GET', '/as')), normResult(router.find('GET', '/as', { async: 'yes' })), normResult(router.find('GET', '/as', {}))]
  })

  both('prettyPrint includeMeta', (factory) => {
    const router = factory({ buildPrettyMeta: (route) => ({ store: route.store, hasStore: route.store !== undefined, path: route.path, re: /x/g, list: [1, 'a', /y/], nothing: null, skip: undefined, nested: ['a', ['b']] }) })
    router.on('GET', '/a/:id', handlerA, { kind: 'A' })
    router.on('POST', '/a/:id', handlerB, { kind: 'B' })
    router.on('GET', '/a/:id', { constraints: { host: 'x' } }, handlerC, { kind: 'C' })
    router.on('GET', '/b', handlerD)
    router.on(['PUT', 'PATCH'], '/b', handlerD)
    router.on('GET', '/c/*', handlerA, { kind: 'wild' })
    router.on('GET', '/d/:x(\\d+)-:y', handlerB, { kind: 'regex' })
    router.on('GET', '/d/:x', handlerC, { kind: 'param' })
    return [
      router.prettyPrint({ includeMeta: true }), router.prettyPrint({ includeMeta: ['store', 'path'] }), router.prettyPrint({ includeMeta: ['missing'] }), router.prettyPrint({ includeMeta: true, commonPrefix: false }),
      router.prettyPrint({ method: 'GET', includeMeta: true }), router.prettyPrint({ method: 'GET', includeMeta: ['list'], commonPrefix: false }), router.prettyPrint()
    ]
  })
  both('prettyPrint merges methods with same constraints and meta', (factory) => {
    const router = factory({ buildPrettyMeta: (route) => ({ s: route.store, hasStore: route.store !== undefined }) })
    router.on('GET', '/x', handlerA, 1)
    router.on('POST', '/x', handlerB, 1)
    router.on('PUT', '/x', handlerC, 2)
    router.on('DELETE', '/x', { constraints: { version: '1.0.0' } }, handlerD, 1)
    router.on('HEAD', '/x', { constraints: { version: '1.0.0' } }, handlerD, 1)
    return [router.prettyPrint({ includeMeta: true }), router.prettyPrint()]
  })
  both('prettyPrint root wildcard and empty root', (factory) => {
    const router = factory()
    router.on('GET', '*', handlerA)
    router.on('GET', '/a', handlerB)
    const empty = factory()
    return [router.prettyPrint(), router.prettyPrint({ method: 'GET' }), router.prettyPrint({ commonPrefix: false }), empty.prettyPrint(), empty.prettyPrint({ method: 'GET' })]
  })

  both('verb shorthands', (factory) => {
    const router = factory()
    const verbs = ['acl', 'bind', 'checkout', 'connect', 'copy', 'delete', 'get', 'head', 'link', 'lock', 'm-search', 'merge', 'mkactivity', 'mkcalendar', 'mkcol', 'move', 'notify', 'options', 'patch', 'post', 'propfind', 'proppatch', 'purge', 'put', 'query', 'rebind', 'report', 'search', 'source', 'subscribe', 'trace', 'unbind', 'unlink', 'unlock', 'unsubscribe']
    for (const verb of verbs) router[verb]('/' + verb, handlerA, verb)
    router.all('/all', handlerB, 'all')
    router.get('/nostore', handlerC)
    return [router.routes.map((r) => [r.method, r.path, r.store]), verbs.map((verb) => normResult(router.find(verb.toUpperCase(), '/' + verb))), normResult(router.find('QUERY', '/all')), normResult(router.find('GET', '/nostore'))]
  })

  for (const url of ['/a//b?next=//x', '//a///b//?q=a//b', '/a//b/?x=1//', '/a//b;p=//q?x=//y']) {
    both(`ignoreDuplicateSlashes keeps the querystring ${url}`, (factory) => {
      const router = factory({ ignoreDuplicateSlashes: true, ignoreTrailingSlash: true, useSemicolonDelimiter: true })
      router.on('GET', '/a/b', handlerA)
      return normResult(router.find('GET', url))
    })
  }

  both('lookup with ctx binds handlers and returns their result', (factory) => {
    const ctx = { tag: 'ctx' }
    const router = factory({ defaultRoute(req, res) { return `default:${this === undefined ? 'none' : this.tag}` } })
    router.on('GET', '/c', function contextual(req, res, params) { return `${this === undefined ? 'none' : this.tag}:${params.x ?? ''}` })
    router.on('GET', '/c/:x', function contextual(req, res, params) { return `${this === undefined ? 'none' : this.tag}:${params.x}` })
    return [
      router.lookup(makeReq('GET', '/c'), makeRes(), ctx),
      router.lookup(makeReq('GET', '/c/7'), makeRes(), ctx),
      router.lookup(makeReq('GET', '/missing'), makeRes(), ctx),
      router.lookup(makeReq('GET', '/c'), makeRes())
    ]
  })
  await bothAsync('lookup with ctx and done passes ctx to strategies and the result to done', async (factory) => {
    const seen = []
    const router = factory({
      constraints: {
        sync: { name: 'sync', storage: makeStorage, deriveConstraint(req, ctx) { seen.push(`sync:${ctx?.tag}`); return req.headers['x-sync'] } },
        async: { name: 'async', storage: makeStorage, deriveConstraint(req, ctx, done) { seen.push(`async:${ctx?.tag}`); setTimeout(() => done(null, req.headers['x-async']), 1) } }
      }
    })
    router.on('GET', '/c', { constraints: { sync: 's', async: 'a' } }, function constrained() { return `constrained:${this.tag}` })
    router.on('GET', '/c', function open() { return `open:${this.tag}` })
    const run = (headers) => new Promise((resolve) => router.lookup(makeReq('GET', '/c', headers), makeRes(), { tag: 'ctx' }, (err, result) => resolve({ err: err && err.message, result })))
    return [await run({ 'x-sync': 's', 'x-async': 'a' }), await run({ 'x-sync': 's' }), await run({}), seen]
  })

  both('prettyPrint orders array-index keys numerically', (factory) => {
    const router = factory()
    for (const path of ['/2', '/10', '/b', '/1', '/a', '/0', '/01']) router.on('GET', path, handlerA)
    const nested = factory()
    for (const path of ['/x/9', '/x/z', '/x/3']) nested.on('GET', path, handlerB)
    return [router.prettyPrint(), router.prettyPrint({ commonPrefix: false }), nested.prettyPrint()]
  })
  await bothAsync('callback lookup forwards the thrown value to done unchanged', async (factory) => {
    const thrownValues = ['stop', 7, null, undefined, { code: 'E' }, new Error('boom')]
    const outcomes = []
    for (const thrown of thrownValues) {
      const router = factory()
      router.on('GET', '/t', (req, res) => {
        res.statusCode = 499
        throw thrown
      })
      const res = makeRes()
      const args = await new Promise((resolve) => router.lookup(makeReq('GET', '/t'), res, (...received) => resolve(received)))
      outcomes.push({
        count: args.length,
        type: typeof args[0],
        same: args[0] === thrown,
        message: args[0] instanceof Error ? args[0].message : null,
        status: res.statusCode
      })
    }
    return outcomes
  })

  both('array-valued constraint headers are not joined into a match', (factory) => {
    const seen = []
    const router = factory({ defaultRoute: () => seen.push('default') })
    router.on('GET', '/v', () => seen.push('plain'))
    router.on('GET', '/v', { constraints: { version: '1.0.0' } }, () => seen.push('v1'))
    router.on('GET', '/h', { constraints: { host: 'h' } }, () => seen.push('host'))
    router.on('GET', '/r', { constraints: { host: /^h\d$/ } }, () => seen.push('regexHost'))
    for (const [url, headers] of [['/v', { 'accept-version': ['1.0.0'] }], ['/v', { 'accept-version': '1.0.0' }], ['/v', { 'accept-version': ['1.0.0', '2.0.0'] }], ['/h', { host: ['h'] }], ['/r', { host: ['h1'] }], ['/h', { host: 'h' }]]) {
      router.lookup(makeReq('GET', url, headers), makeRes())
    }
    return seen
  })
  await bothAsync('missing constraint store after a failed rebuild reaches done as an error', async (factory) => {
    const router = factory()
    router.on('GET', '/v', { constraints: { version: '1.0.0' } }, function versionOnly() { return 'versionOnly' })
    router.on('GET', '/v', { constraints: { host: 'h' } }, function hostOnly() { return 'hostOnly' })
    let error = null
    try {
      router.on('GET', '/v', { constraints: { version: 'invalid' } }, function invalid() { return 'invalid' })
    } catch (caught) {
      error = caught.message
    }
    const run = (headers) => new Promise((resolve) => router.lookup(makeReq('GET', '/v', headers), makeRes(), (err, result) => resolve({ error: err === null ? null : describeError(err), result: result ?? null })))
    return { error, both: await run({ 'accept-version': '1.0.0', host: 'h' }), versionOnly: await run({ 'accept-version': '1.0.0' }), neither: await run({}) }
  })
  both('hasRoute validates the wildcard position before the missing child', (factory) => {
    const router = factory()
    router.on('GET', '/a/', handlerA)
    const outcome = (path) => {
      try {
        return router.hasRoute('GET', path)
      } catch (error) {
        return `throws: ${error.message}`
      }
    }
    return ['/a/*/extra', '/a/*', '/b/*/extra'].map(outcome)
  })

  both('findRoute resolves the root wildcard through the route index', (factory) => {
    const router = factory()
    router.get('*', handlerA)
    router.get('/a/', handlerB)
    return [normRoute(router.findRoute('GET', '/*')), router.hasRoute('GET', '/*'), router.findRoute('GET', '/a/*'), router.hasRoute('GET', '/a/*'), router.findRoute('POST', '/*')]
  })
  both('a regex segment longer than its parameters and static parts can hold is over maxParamLength unrun', (factory) => {
    const router = factory({ maxParamLength: 3, onMaxParamLength: function tooLong() {} })
    router.on('GET', '/f/:a-:b', handlerA)
    router.on('GET', '/n/:id(^\\d+).png', handlerB)
    return ['/f/' + 'x'.repeat(20), '/f/ab-cd', '/f/abc-def', '/f/abcd-e', '/n/123.png', '/n/' + 'x'.repeat(8), '/n/1234.png'].map((path) =>
      normResult(router.find('GET', path))
    )
  })
  both('findRoute and hasRoute normalize the path as on() does', (factory) => {
    const router = factory({ ignoreDuplicateSlashes: true, ignoreTrailingSlash: true })
    router.on('GET', '/a/b', handlerA)
    router.on('GET', '/p/:id', handlerB)
    return ['//a//b/', '/a/b/', '/a//b', '//p//:id/', '/p/:id/'].map((path) => [normRoute(router.findRoute('GET', path)), router.hasRoute('GET', path)])
  })
  both('a path without a leading slash is the asterisk form or an absolute URL', (factory) => {
    const router = factory()
    router.on('GET', '/admin', handlerA)
    router.on('OPTIONS', '*', handlerB)
    return [
      ['GET', '*admin'],
      ['GET', 'admin'],
      ['GET', 'http://h/admin'],
      ['OPTIONS', '*'],
      ['GET', 'x://h/admin']
    ].map(([method, path]) => normResult(router.find(method, path)))
  })
  const hostStorage = shim.HostStorage ? new shim.HostStorage() : null
  assert.ok(hostStorage, 'HostStorage is exported')
  hostStorage.set(/^h\d+$/, 1)
  for (let i = 0; i < 5000; i++) hostStorage.get(`h${i}`)
  assert.ok(hostStorage.regexCache.size <= 1000, `regex host cache holds ${hostStorage.regexCache.size} entries`)
  assert.equal(hostStorage.get('h4999'), 1)
  assert.equal(hostStorage.get('h0'), 1)
  assert.equal(hostStorage.get('nope'), undefined)
  count++

  return count
}
