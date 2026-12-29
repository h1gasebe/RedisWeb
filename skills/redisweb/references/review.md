# Evidence-driven review

The Playwright helpers look for a project-local installation, then one available to this skill. Run only on a trusted local build with non-production test data. Review redirects and side effects before loading it. The capture script only accepts a loopback entry URL. The page itself may load remote dependencies. Preserve the user's own framework, test server and browser policy. If CLI browser access is unavailable, perform the same checks with authorized browser tools. Never weaken a sandbox for convenience.

## Capture and compare

```sh
node "<RW>/scripts/inspect.mjs" http://127.0.0.1:5173/ --sizes 1440x900,1024x768,390x844,320x568 --stops 0,.5,1
node "<RW>/scripts/inspect.mjs" http://127.0.0.1:5173/ --region ".sequence" --ready "[data-scene-ready]" --video yes --sweep yes
node "<RW>/scripts/inspect.mjs" http://127.0.0.1:5173/ --browser webkit --mode reduce --sizes 390x844
node "<RW>/scripts/inspect.mjs" http://127.0.0.1:5173/ --mode no-gl --stops 0,1
node "<RW>/scripts/diff.mjs" approved.png revision.png changes.png
```

Use actual URLs and selectors. Select the outer scroll container around the sticky stage. Default stop fractions are 0, .1, .25, .5, .75, .9, 1 and back. Adjust the 400 ms wait with `--settle 800` for damped movement. Use `--reverse no` for a single pass or `--mode no-js` for static recovery. `--browser` accepts chromium, firefox and webkit when installed. Playwright videos need its FFmpeg runtime. The optional continuous three-second sweep estimates RAF cadence in this browser. It does not measure GPU time or device FPS. Test genuine wheel, touch and keyboard paths separately. Emulation is not a physical phone test.

Read report.json and **open the PNGs** under the returned directory. Review recordings when supported. Exit 2 flags possible issues including overflow, errors, broken images, missing names and unexpected scroll position. Confirm each finding on the rendered UI. A clean report does not verify appearance or all interactions. `diff.mjs` compares equally sized images with a 12/255 per-channel tolerance and writes a new heatmap if requested. Capture equivalent content, clock, viewport and camera states before interpreting changes. Check frozen areas at full size. Keep reports, captures and recordings private.

## Practical checks

- Look at the first two seconds, each transition midpoint and its resting state. Is the offer clear? Does the model reveal something unique? Are highlights clipping, decals distorted or letters colliding? Is there a clean way to act without completing the sequence?
- Try abrupt reversal, fast scrolling, repeated clicks, keyboard-only navigation, reduced motion, narrow landscape, slow images, reload midway and Back. Test a new logo, long localized labels, empty results, large prices, errors and unavailable items.
- Check browser console, network failures, layout shifts, WebGL disposal after navigation, hidden tab load, shader failure, high DPR, device rotation, audio permission denial and mute persistence. Retain the poster until a successful frame. Confirm the last gallery item is reachable.
- Walk the original task matrix, with a sandbox for writes. Confirm essential functions, URLs and legal copy. For a live-only source, identify what remains unverified. Keep verified builds separate from preview sketches.

## Decide and record

A broken task, lost brand, missing core 3D, inaccessible controls, missing requested sound, fabricated claim or unlicensed asset cannot be offset by an aesthetic score. Report any such gap. For full projects use a private evidence-backed rubric when ranking revisions. Weight visual impact 25, originality 15, 3D 15, choreography 15, spatial scrolling 10, composition and type 10, mobile 5 and performance 5. Cite a frame, observed behavior or measurement for each judgment. Leave untested dimensions unscored. Never treat a total as a release certificate.

Identify the weakest visible moment, reproduce it, make the smallest change that addresses it, then repeat the exact check and a neighboring route. If a revision damages a locked choice, selectively restore the agent-owned part, respecting newer edits. End with a checkpoint listing the run path, verified widths, remaining risks and most useful next action.
