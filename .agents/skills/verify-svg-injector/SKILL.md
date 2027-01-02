---
name: verify-svg-injector
description: Checks svg-injector's packed build in a real browser through its examples. Use before opening a PR that touches src/, examples/, dependencies or the build, and to see an example running against the local code.
---

# Verify svg-injector

`npm test` runs the library in Chromium, Firefox and WebKit, but from an unpublished bundle and against a mocked network, and it never opens an example. `npm run verify` packs the working tree, installs that tarball into a copy of every example, and opens each built example in Chromium, from a real server.

The examples have no lock files, so this runs unpinned third-party code on your machine. Run it where that is acceptable, or leave it to the `examples` job in CI.

## Run it

```
npm run verify
npm run verify -- api-usage sprite-usage
```

Then look at `verify-results/screenshots/<example>.png` for each example your change affects. A pass means the assertions held, not that the page looks right. For a failure, the output names a trace, and `verify-results/report` has the whole run.

`scripts/verify.mjs` explains how it works. The assertions are in `test/examples.test.ts`, which fails when an example has no entry, so a new example needs one there that asserts what the example exists to show. An example that fails on purpose lists each problem it causes in `expectedProblems`.

## Look at one example

```
npm run verify -- --serve eval-scripts
```

This stays in the foreground, so run it in the background and wait for the `Serving at` line. Open the URL it prints with whatever browser tool you have, and use the page as a reader of the example would. A console 404 for `favicon.ico` is only the browser asking for one. It serves a copy, so restart it after an edit. Interrupt it when you are done, which also removes the copy.

## Evidence for the PR

- **`src/`, build output, `package.json` exports or a runtime dependency**: the result of a full `npm run verify`, and what you saw in the examples that use the changed behaviour.
- **A bug fix that a browser can show**: also a check that fails without the fix, and the failure it gave. Put it in the library suite, `test/*.test.ts`, which runs in all three browsers. Put it in `test/examples.test.ts` only if it needs the packed build, a bundler or a real server.
- **`make-ajax-request.ts` or `load-svg.ts`**: also the run in `test/manual/README.md`, which covers response headers and `file://` loads that nothing here does.
- **One example**: the result for that example, what its screenshot shows, and the CodeSandbox check below.
- **Every example, or their dependencies**: a full run, and the CodeSandbox check below for at least one.
- **Docs, or the library suite only**: no run, just the line below saying that nothing visible changed.

Then show what changed on screen:

- **A visible change**: before and after screenshots of only the views that changed, side by side.
- **Movement, such as an animation or a loading state**: a short video, only when a still image cannot show it.
- **Nothing visible changed**: no images, just one line saying so.

An attached file is public when the repository is, so show only this repository's own examples. Never commit one. Save them outside the repository, in `<media>` below.

Commit your work, run `git switch --detach "$(git merge-base origin/master HEAD)"`, and serve the example as above and save `before.png`. Then `git switch -`, serve it again and save `after.png`.

Show only what changed, or it will be too small to see in the table: use a small window, or give `screenshot` a selector to crop to one element, as here for `eval-scripts`:

```
npx --no-install playwright cli open <url>
npx --no-install playwright cli resize 500 600
npx --no-install playwright cli click "text=Inject both again"
npx --no-install playwright cli screenshot .cases --filename=<media>/after.png
npx --no-install playwright cli close
```

Most examples only inject an image, so a video is rarely needed. To record one, run `video-start <media>/after.webm --size 500x600` before the clicks and `video-stop` after them, in a window at least 500 wide.

Put this in the description, `<media>/body.md`. A video goes below the table as `![Recording](./after.webm)`, with a blank line above it, which makes it a player, and needs its own `--attach`:

```markdown
| Before | After |
| --- | --- |
| ![Blue circle](./before.png) | ![Red circle](./after.png) |
```

Attach the files with `gh` 2.103 or later, which replaces those paths, then check them on the PR page. `gh pr edit <number>` takes the same `--body-file` and `--attach`. If you cannot attach them, say so in the PR and ask a person to add them.

```
gh pr create --title "<title>" --label <label> --body-file <media>/body.md --attach <media>/before.png --attach <media>/after.png
```

## CodeSandbox

CodeSandbox blocks automated browsers, so a person has to do this in their own Chrome. Once the branch is pushed, give them `https://codesandbox.io/p/devbox/github/tanem/svg-injector/tree/<branch>/examples/<example>` and ask whether the preview renders. Until they answer, say in the PR that it has not been checked. The sandbox installs `@tanem/svg-injector@latest`, so it shows that the example opens there, not that unreleased library code works.
