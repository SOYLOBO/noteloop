# Contributing to Noteloop

A useful bug report includes the instrument and tuning, the browser and operating system, steps to reproduce, and what you heard or saw. Try the built-in study first. For a transcription issue, describe the expected pitches and approximate timestamps. Only share recordings that you have permission to publish. Remove identifying details from screenshots and logs.

## Local workflow

1. Fork the project and create a branch from `main`.
2. With Node.js 22 or 24, run `npm ci` and `npm run check`. The check builds both outputs before testing them.
3. Run `npm start`. Try the change at a narrow phone width and on desktop. For changes to model or asset loading, also open `offline/Noteloop.html` with the network disabled.
4. Add a regression test when fixing behavior. Use synthetic tones, simulated motion or the original example so tests can run without a private recording.
5. Explain the change, its limitations and your test results in the pull request. Review the staged file list before publishing.

Keep recognition and export local. Send no recordings, derived notes or telemetry off the device. Avoid adding a network requirement for playback. Include attribution and license information for new dependencies. Keep personal lessons and generated builds out of source changes.

## Publishing

Merging a pull request or pushing to `main` automatically updates [Noteloop](https://soylobo.github.io/noteloop/) after both Node.js test jobs pass. The workflow publishes the Node.js 24 build to `gh-pages`, the branch GitHub Pages serves from its root. Changes made directly to that branch can be overwritten by the next deployment.

Check [the workflow run](https://github.com/SOYLOBO/noteloop/actions/workflows/check.yml) to see the deployment result. To retry the current version, select **Run workflow** on `main`. To restore an earlier version, revert the relevant source change on `main`. The workflow skips publishing a rerun of an older commit.
