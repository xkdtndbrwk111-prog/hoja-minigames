import assert from 'node:assert/strict';
import {extraScopedPresentation} from './extra-scoped-presentation.mjs';
for(const id of ['stairs','shop','dance']){const p=extraScopedPresentation(id);assert.equal(p.requiresChoice,false);assert.equal(typeof p.adapter.mount,'function');assert.equal(p.adapter.cards,undefined)}
assert.throws(()=>extraScopedPresentation('jump'),/UNAVAILABLE/);assert.throws(()=>extraScopedPresentation('toString'),/UNAVAILABLE/);
console.log('EXTRA_SCOPED_PRESENTATION_PASS');
