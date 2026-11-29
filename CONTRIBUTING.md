# Contributing

Thanks for helping. Issues and pull requests are welcome at https://github.com/teunardio/grumi-check.

## Setup

```sh
npm ci
npm test        # vitest and a type check
npm run build   # ESM and .d.ts into dist/
```

Node 20 or newer.

## Ground rules

- No runtime dependencies. The package must keep working in browsers and Node without a bundler shim.
- The privacy model is the point of the package: nothing may send an address or a local part over the network. Only
  domains go to the API. Pull requests that weaken this are not accepted.
- Every change comes with tests. The syntax check must keep matching validator.js with the options in
  `test/syntax.test.ts`.
- Adding a domain to `POPULAR_DOMAINS`: it must be a large consumer mail provider. Mention a source in the pull request.
- Keep the reason codes and status rules in line with the Grumi API. Changing them is a breaking change.

## Reporting a security problem

Please do not open a public issue. Mail hello@grumi.app instead.
