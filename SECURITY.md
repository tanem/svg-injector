# Security Policy

## Supported versions

Only the latest release is supported. Fixes land on `master` and go out in the next release; there are no backports to earlier versions.

## Scope

In scope:

- The code published to npm as `@tanem/svg-injector`. That includes any way around the protections the README documents, such as a `<script>` in an SVG running while `evalScripts` is `'never'`, or an SVG reaching the page without passing through `beforeEach`.
- The build and release workflows in this repository, where a flaw could affect the published package.

Out of scope:

- Risks of injecting untrusted SVGs that the [Security section of the README](README.md#security) leaves to you to handle. The library doesn't sanitise what it injects, so event-handler attributes, `javascript:` links and `<style>` elements stay live unless you remove them, and `evalScripts` set to `'always'` or `'once'` runs whatever scripts the file contains.
- Vulnerabilities in development dependencies that don't affect the published package, which has no runtime dependencies.
- The projects in `examples/`, which are for demonstration only.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's [private vulnerability reporting](https://github.com/tanem/svg-injector/security/advisories/new) rather than opening a public issue.

Expect an initial response within a week. If the report is accepted you'll be credited in the advisory unless you'd rather not be.
