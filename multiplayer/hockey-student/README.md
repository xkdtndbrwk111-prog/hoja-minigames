# Hockey student client: unfinished foundation

This directory is a work in progress, not a playable client. It contains isolated
presentation and input helpers; they are not wired into the student entry page,
the shared match scene, or the Go host. Run their tests with:

```sh
node --test multiplayer/hockey-student/*.test.mjs
```

The candidate server is the source of truth for collisions, score, items and
specials. `presentation.mjs` interpolates received positions only and rotates
both axes for seat 1. `input.mjs` builds the candidate timestamped input shape;
the eventual caller must flush at 60 Hz only while connected and live. Neither
module by itself supplies local mallet prediction, rendering, or networking.

## Server contract requests for faithful presentation

The following are requests for review, not changes to the server or a claim that
the protocol must change before a basic game can be rendered:

* `snapshot().lu` sends `[kind,x,y]`, but the canonical renderer uses each
  lunch item's `owner` for its glow and outline. Send the owner as well.
* The canonical renderer uses `specialCut.aim` to draw a shot's aim line, but
  `sp` contains only attacker and remaining time. Expose the authoritative aim
  when present, or an equivalent event.
* The renderer uses goal-camp penalty state, `smashSide`, and `puckHidden`, but
  the snapshot does not expose them directly. Supply these for faithful goal,
  penalty and item presentation, or specify supported derivations explicitly.
* The server's per-tick burst event omits original colors and speed; text events
  omit position and styling. Preserve these if exact original VFX are required.
* On a page reload or replacement of an active socket, document a safe input
  sequence baseline. The input buffer rejects reused sequences, whereas replacing
  an active socket does not necessarily reset it via `presence(false)`.

## Remaining work

Integrate common admission, character selection, waiting and result screens;
adapt the original renderer, audio and special cut-ins; wire real WebSocket
input and state; reconcile responsive local mallet movement; present pause,
reconnection, resume and pending decisions; validate orientation in browsers;
and write and pass two-browser E2E against an actual Go host. No playable HTML
or execution link is available yet. The original server, production files and
device are untouched.
