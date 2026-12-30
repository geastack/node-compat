# Edits against upstream (nestjs/nest v12.6.3 @ b05385b)

Policy: the vendored files are edited only where the whole-program `strict`
checking of this target rejects code platform-node compiles under its own
`noImplicitAny: false` / `useUnknownInCatchVariables: false` tsconfig, and
each edit is listed here with the upstream line. Behaviour is unchanged.

| File | Upstream line | Edit | Why |
|---|---|---|---|
| `body-parser/body-parser.ts` | 741 `throw toParseError(error, text);` | `error instanceof Error ? error : new SyntaxError(String(error))` | catch variable is `unknown` under `strict`; `toParseError` takes `Error`. `JSON.parse` and `secure-json-parse` only ever throw `SyntaxError`, so the fallback branch is unreachable in practice. |
| `body-parser/body-parser.ts` | 3 `import contentType from 'content-type';` and 219-220 `contentType.parse(header)` | `import { parse as parseContentType } from 'content-type';` / `parseContentType(header)` | the package compiles from its TypeScript source here, which has named exports only; the default import exists upstream through `esModuleInterop` over the published CommonJS build. |

## No-boxing typing

The find-my-way shim (`runtime/node/nest/shims/find-my-way`) types the route
store as a type parameter instead of the package's `any`, so the vendored
route table names its store type and drops its `as any` casts. Behaviour is
unchanged.

| File | Upstream line | Edit | Why |
|---|---|---|---|
| `router/route-table.ts` | 398 `FindMyWay.Instance<FindMyWay.HTTPVersion.V1>` | `FindMyWay.Instance<RouteRecord>` | the shim's router is generic over the store; the package's typings are generic over the HTTP version (node-compat has no http2 server). |
| `router/route-table.ts` | 423 `FindMyWay(routerOptions)` | `FindMyWay<RouteRecord>(routerOptions)` | names the store type at construction. |
| `router/route-table.ts` | 601 `this.router.on(treeMethod as any, ...)` | `treeMethod as FindMyWay.HTTPMethod` | `any` is refused by geatsc; the method is one of the shim's `HTTPMethod` union (the registration is in a try/catch that falls back on a throw, as upstream). |
| `router/route-table.ts` | 720 `router: FindMyWay.Instance<FindMyWay.HTTPVersion.V1>` | `FindMyWay.Instance<RouteRecord>` | as 398. |
| `router/route-table.ts` | 724 `router.find(method as any, path)` | `router.find(method, path)` | the shim's `find` takes the method as a string, as the package's runtime does. |
| `router/route-table.ts` | 731-732 `result.store as RouteRecord` / `result.params as Record<string, string>` | `result.store` / `result.params` | typed by the generic result (`RouteRecord`, narrowed by the `null` check above; `{ [name: string]: string \| undefined }`). |

## Certification typing

geatsc certifies only what it can type statically: no `any` that is read
dynamically, no object built through a reassigned `function () {}` prototype,
no `Object.assign` onto an Error, no `instanceof` against a typed-array
constructor, no `Array.from` with a mapping callback, and a missing key of a
map typed `{ [name: string]: string }` reads as the empty string. These edits
type what the package left dynamic; behaviour is unchanged except where a
row says so.

| File | Upstream line | Edit | Why |
|---|---|---|---|
| `router/route-table.ts` | 14, 26, 75 `params: Record<string, any>` and 19, 76 `paramsByHandler?: Record<string, any>[]` | `params: RouteParams`, a new exported interface `{ [name: string]: string \| string[] }` | the shapes path-to-regexp and find-my-way produce: a string per parameter, a string array per wildcard. |
| `router/route-table.ts` | 110-111 `const ParamsObject = function () {} as unknown as new () => Record<string, any>; ParamsObject.prototype = Object.create(null);` and 778, 788 `new ParamsObject()` | removed; `let params: RouteParams = {}` and `params = {}` | a constructor made from a function with a reassigned prototype has no runtime conversion; a compiled map has no prototype to pollute, so a null-prototype object buys nothing here. |
| `router/route-table.ts` | 114 `Array.from({ length: 32 }, (_, i) => \`p${i}\`)` | a `for` loop pushing the 32 names | `Array.from`'s mapping callback is called with `(undefined, index)` by the runtime, which does not match the `(value, number)` callable. |
| `router/route-table.ts` | 120 `type Matcher = ... { params: Record<string, any> }` and 244 `exceedsMaxParamLength(params: Record<string, any>, ...)` | `RouteParams` | as 14. |
| `router/route-table.ts` | 161, 170 `return (pathname: string) => matcher(pathname) as any;` | `return matcher;` | the path-to-regexp shim's match function already has the `Matcher` shape; the `as any` erased it. |
| `router/route-table.ts` | 2 `import { METHODS } from 'http';` | `import { httpMethods as METHODS } from 'http';` | this target's `http` module exports Node's method list as `httpMethods` (the compiler keys module-level globals by bare name, and an HTTP framework's own `METHODS` would collide with it); the list is the same. |
| `router/route-table.ts` | 166-169 `match(variants.map(tokens => new TokenData(tokens)), { ... })` | `const paths: Path[] = []` filled by a `for` loop, then `match(paths, { ... })` | `match` takes `Path \| Path[]`; a `TokenData[]` has no runtime conversion into that union, an array stated as `Path[]` is one of its members. |
| `router/route-table.ts` | 528-534 `variant.tokens.map(token => token.type === 'param' ? { ...token, name: positionalName(index++) } : ...)` | `const tokens: Token[] = []` filled by a `for` loop pushing `{ type: 'param', name }`, `{ type: 'wildcard', name: '*' }` or the token itself | the spread literals type the mapped array as a union other than `Token`, and an array of one union has no live conversion to an array of another (`new TokenData(tokens)` refuses to certify). |
| `router/route-table.ts` | 3 `import { compile, match, parse, TokenData, type Token } from 'path-to-regexp';` and 539-540 `matcher(toPath(wildcard ? { ...values, '*': wildcard } : values))` | adds `type ParamData` (and `type Path`, for 166-169); a `ParamData` built by copying each key of `values`, then `'*'` set to the wildcard when present | a spread of a `string \| undefined` map beside a `string[]` key has no runtime conversion into the literal's slots; the same keys and values reach `toPath`. |
| `router/route-table.ts` | 802 `Object.assign(params, result.params);` | a `for` over `Object.keys(result.params)` assigning each key | `Object.assign` onto a dictionary is not lowered; the same keys and values are copied. |
| `router/route-table.ts` | 820-823 `params[names[i]] = ... : values[positionalName(i)]` | the value is assigned only when defined | `RouteParams` has no `undefined`; find-my-way fills every positional parameter of a route it matched, so no key is left out in practice. |
| `router/node-router.ts` | 1 `import { type IncomingMessage, METHODS, type ServerResponse } from 'http';` | `import { type IncomingMessage, type ServerResponse, httpMethods as METHODS } from 'http';` | as route-table 2. |
| `router/node-router.ts` | 24 `type PathMatcher = ... params: any` | `params: RouteParams` (imported) | as route-table 14. |
| `adapters/node-request.ts` | 13 `import { parse as parseQueryString } from 'fast-querystring';` | adds `type ParsedQuery` | the query's static type (below). |
| `adapters/node-request.ts` | 20 | adds `import type { RouteParams } from '../router/route-table.js';` | the params' static type (below). |
| `adapters/node-request.ts` | 55-63 `const NODE_APP = Object.freeze({ get(setting: string): unknown {...} })` and 250 `get app(): { get(setting: string): unknown }` | `class NodeApp { get(setting) {...} }`, `Object.freeze(new NodeApp())`, `get app(): NodeApp` | a method of an object literal is a function-valued property, which has no runtime conversion to its declared return type; a class method does. |
| `adapters/node-request.ts` | 126 `declare params: Record<string, any>;` | `declare params: RouteParams;` | as route-table 14. |
| `adapters/node-request.ts` | 136 `declare body: any;` and 268-272 `Object.defineProperty(NodeRequest.prototype, 'body', { value: undefined, writable: true, configurable: true })` | `body: any = undefined;` (a field) | `Object.defineProperty` on a class prototype is not lowered; a compiled instance has the slot in its layout, so the field costs no per-request property write. `'body' in req` stays true. |
| `adapters/node-request.ts` | 152, 157, 168 `Record<string, any>` for `[QUERY]`, `get query()`, `set query()` | `ParsedQuery` (`{ [key: string]: string \| string[] }`) | what fast-querystring's `parse` returns; a map of `string \| string[]` has no runtime conversion to a map of `any`. |
| `adapters/node-request.ts` | 866-868 `return view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength)` | `return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)` | `instanceof Uint8Array` has no runtime helper. Behaviour: a `Uint8Array` body is sent through a new view over the same bytes rather than itself; the bytes written are the same. |
| `body-parser/body-parser.ts` | 172-186 `createHttpError(statusCode, message, type, properties: object = {}, ErrorClass: typeof Error = Error)` with `Object.assign(new ErrorClass(message), {...})` | `class BodyParserError extends Error` carrying `status`, `statusCode`, `expose`, `type` and the package's properties (`encoding`, `charset`, `expected`, `length`, `limit`, `received`, `code`, `body`) as fields; `createHttpError(..., properties: BodyParserErrorProperties = {}, name = 'Error')` | `Object.assign` onto an Error and a constructor passed as a value have no call ABI. Behaviour: the error's `name` is `'SyntaxError'` where the package threw a `SyntaxError` (731), but it is not `instanceof SyntaxError`. |
| `body-parser/body-parser.ts` | 500 `createHttpError(400, error.message, 'stream.error', {}, Error)` | `createHttpError(400, error.message, 'stream.error')` | the default class, spelled by the new signature's default name. |
| `body-parser/body-parser.ts` | 536-550 `toVerifyError`: `(failure as any).status \|\| (failure as any).statusCode \|\| 403`, `Object.assign(failure, {...})` | `verifyErrorStatus(failure)`/`verifyErrorType(failure)` read the fields through `in` + `typeof` guards; the result is a new `BodyParserError` with the thrown error's `message` and `name` | as 172-186. Behaviour: the error passed to `next()` is the new `BodyParserError`, not the `verify` callback's own object (its stack and other own properties are not carried). |
| `body-parser/body-parser.ts` | 582-589 `toParseError`: `Object.assign(error, {...})` | `new BodyParserError(400, error.message, 'entity.parse.failed', { body: text }, error.name)` | as 172-186; same behaviour note. |
| `body-parser/body-parser.ts` | 733 `SyntaxError,` | `'SyntaxError',` | the name the new signature takes in place of the class. |
| `body-parser/body-parser.ts` | 5, 845 `secureJson.scan(body, poisoningActions)` | `import secureJson, { scanQuery } from 'secure-json-parse'`; `scanQuery(body, poisoningActions)` | The generic `scan<T>` instantiated at qs's `ParsedQs` (a recursive dictionary) has no conversion to its `Record<string, unknown>` body; `scanQuery` is the same walk over `ParsedQs`, in the secure-json-parse shim. |
| `body-parser/body-parser.ts` | 4, 788-794 `const decoder = (value: string, defaultDecoder: (value: string, ...args: any[]) => string, charset: string, type) => {` | `import qs, { type Charset, type Decoder, type DefaultDecoder } from 'qs'`; `const decoder: Decoder = (value: string, defaultDecoder: DefaultDecoder, charset: Charset, type): string \| null => {` | The arrow's own signature (`charset: string`, a `...args: any[]` decoder, a `string` result) is a different callable ABI from qs's `Decoder`, and the certifier has no structural conversion between two callables; stated as the type the option takes. Its `defaultDecoder(value, defaultDecoder, charset)` call (799) becomes `defaultDecoder(value, undefined, charset)`: the qs shim's `DefaultDecoder` ignores (and types as `undefined`) the second argument, so the type is not recursive. |
| `adapters/node-request.ts` | 447 `const text = JSON.stringify(body);` | `const text: string \| undefined = JSON.stringify(body);` | the lib types `JSON.stringify` as returning `string`; it returns `undefined` for an undefined body. The compiled program reads a cell typed `string` as present and throws for the absent result (`res.json(req.body)` with no body: a 500). Node's behaviour is unchanged. |
| `adapters/utils/on-response-close.util.ts` | 31-32 `response: NodeJS.WritableStream & { req?: { socket?: unknown } }` | `response: ServerResponse` (type imported from `http`) | through the structural type the response reaches `finished()` as a `Writable`, which has no runtime conversion to that function's stream record; every caller passes a `ServerResponse`. |
| `adapters/utils/set-text-content-type.util.ts` | 9-10 `export function setTextContentType(response: NodeResponse<IncomingMessage>, ...)` | `setTextContentType<Request extends IncomingMessage>(response: NodeResponse<Request>, ...)` | the program constructs `NodeResponse` only at its own request class, and a generic class at an instantiation the program never constructs has no class object to pass; the function takes the caller's instantiation instead. |
