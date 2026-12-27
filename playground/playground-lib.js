/* Playground helpers shared by the page and the tests: genre templates,
   share-link encoding (#code=… editable, #view=… read-only; both carry the
   whole board, like Mermaid Live) and the scripted agent-edit replay. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GDMPlayground = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEMPLATES = {
    lighthouse: {
      name: 'Cozy idle — Tiny Lighthouse',
      text: `@board "Tiny Lighthouse" { desc: "A cozy idle game: keep the light burning, guide boats home"; }
@milestone v0.1 "First night" shipped;
@milestone v0.2 "Storms" building;
@loop core "Keep the light on" { path: fish -> coins -> buy_oil -> lamp -> boats -> fish; }

area#harbor shipped {
  action#fish "Catch fish" @v0.1 { desc: "Tap the water to cast", "Bigger fish bite at night"; }
  currency#coins @v0.1;
  action#buy_oil "Buy lamp oil" @v0.1 { desc: "Costs 20 coins a barrel"; }
}
area#tower "Lighthouse" shipped {
  system#lamp "The lamp" @v0.1 { desc: "Burns oil through the night"; }
  system#boats "Boats come home" @v0.1 { desc: "Each boat that docks brings fish"; }
  system#storm "Storm nights" building @v0.2 { desc: "The lamp burns twice as fast"; }
}
@arrows {
  fish -gain-> coins -spend-> buy_oil -> lamp;
  lamp -> boats -> fish;
  storm -reset-> lamp "drains oil";
}
`,
    },
    deckbuilder: {
      name: 'Roguelike deckbuilder — Ashen Spire',
      text: `@board "Ashen Spire" { desc: "Climb the spire, draft a deck, die smarter"; }
@milestone v0.1 "First climb" shipped;
@milestone v0.2 "Elites and relics" building;
@loop run "One run" { path: fight -> gold -> shop -> deck -> elite -> relic -> fight; }
@loop meta "Between runs" { path: death -> embers -> unlocks -> fight; }

area#combat shipped {
  action#fight "Card combat" @v0.1 { desc: "3 energy a turn, draw 5, enemy intents shown"; }
  currency#gold @v0.1;
  system#elite "Elite fights" building @v0.2 { desc: "Harder fights, guaranteed relic"; }
  reward#relic "Relics" building @v0.2 { desc: "Passive rules that bend the deck"; }
}
area#deckbuilding "Deckbuilding" shipped {
  screen#shop "Shop" @v0.1 { desc: "Buy cards, remove cards, heal"; }
  progress#deck "Your deck" @v0.1 { desc: "Draft 1 of 3 after every fight"; }
}
area#meta shipped {
  system#death "Death" @v0.1 { desc: "A run ends, embers are kept"; }
  currency#embers @v0.1;
  reward#unlocks "Unlocks" @v0.1 { desc: "New cards enter the draft pool"; }
}
@arrows {
  fight -gain-> gold -spend-> shop -> deck -> fight;
  deck -> elite -unlock-> relic;
  relic -boost-> fight;
  fight -> death -gain-> embers -spend-> unlocks -unlock-> deck;
}
`,
    },
    metroidvania: {
      name: 'Metroidvania — Sunken Bell',
      text: `@board "Sunken Bell" { desc: "Dive the flooded cathedral, ring the bell, drain the nave"; }
@milestone v0.1 "The nave" shipped;
@milestone v0.2 "The crypt" building;
@loop explore "Explore and unlock" { path: explore -> ability -> shortcut -> boss -> key -> explore; }

area#nave "The Nave" shipped {
  action#explore "Explore" @v0.1 { desc: "Swim, climb and map the flooded halls"; }
  reward#ability "Double jump" @v0.1 { desc: "Reach the organ loft"; }
  system#shortcut "Shortcuts" @v0.1 { desc: "Open gates back to the save bell"; }
}
area#crypt "The Crypt" building {
  system#boss "The Drowned Cantor" building @v0.2 { desc: "A boss that floods the arena in phases"; }
  reward#key "Bell key" building @v0.2 { desc: "Opens the bell tower door"; }
  currency#pearls building @v0.2;
  screen#shrine "Shrine" building @v0.2 { desc: "Spend pearls on breath and health"; }
}
@arrows {
  explore -unlock-> ability -unlock-> shortcut -> explore;
  ability -> boss -unlock-> key -unlock-> explore;
  explore -gain-> pearls -spend-> shrine;
  shrine -boost-> explore;
}
`,
    },
  };

  function encodeShare(text) {
    const bytes = new TextEncoder().encode(String(text));
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeShare(code) {
    code = String(code);
    if (!/^[A-Za-z0-9_-]+$/.test(code) || code.length > 200000) throw new Error('bad share link');
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    let bytes;
    if (typeof atob === 'function') {
      const bin = atob(padded);
      bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    } else bytes = new Uint8Array(Buffer.from(padded, 'base64'));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }


  /* Scripted "agent edit replay" — a simulation, not a live agent. Pure data
     so tests can assert the story the UI tells: clean board → agent adds a
     currency source with no sink → design lint flags the dead-end currency →
     agent adds a sink → lint clears. Each step's text must parse on its own. */
  const REPLAY_BASE = `@board "Tiny Lighthouse" { desc: "Keep the light burning, guide boats home"; }
@loop core "Keep the light on" { path: fish -> coins -> buy_oil -> lamp -> boats -> fish; }

area#harbor {
  action#fish "Catch fish" { desc: "Tap the water to cast"; }
  currency#coins { desc: "Earned from fish, spent on oil"; }
  action#buy_oil "Buy lamp oil" { desc: "Costs 20 coins a barrel"; }
}
area#tower "Lighthouse" {
  system#lamp "The lamp" { desc: "Burns oil through the night"; }
  system#boats "Boats come home" { desc: "Each boat that docks brings fish"; }
}
@arrows {
  fish -gain-> coins -spend-> buy_oil -> lamp;
  lamp -> boats -> fish;
}
`;
  // Agent adds Pearls as a new source, but forgets anywhere to spend them.
  const REPLAY_DEAD_END = REPLAY_BASE
    .replace('  system#boats', '  currency#pearls { desc: "Shiny pearls from docked boats"; }\n  system#boats')
    .replace('  lamp -> boats -> fish;\n}', '  lamp -> boats -> fish;\n  boats -gain-> pearls;\n}');
  // Agent fixes it: a shrine sink that spends pearls and boosts fishing.
  const REPLAY_FIXED = REPLAY_DEAD_END
    .replace('  system#boats', '  screen#shrine "Harbor shrine" { desc: "Spend pearls on luck and lanterns"; }\n  system#boats')
    .replace('  boats -gain-> pearls;\n}', '  boats -gain-> pearls -spend-> shrine;\n  shrine -boost-> fish;\n}');

  const REPLAY_STEPS = [
    { holdMs: 3400, text: REPLAY_BASE,
      caption: 'Start — a clean loop: fish earn coins, coins buy oil, the lamp brings boats home. Design lint is clean.' },
    { holdMs: 3400, text: REPLAY_DEAD_END,
      caption: 'Agent edit (simulation): add Pearls, earned when boats dock — but nothing spends them yet.' },
    { holdMs: 3800, text: REPLAY_DEAD_END,
      caption: 'Design lint catches it: “Pearls” is a dead-end currency players will hoard.' },
    { holdMs: 4200, text: REPLAY_FIXED,
      caption: 'Agent fix: add the Harbor shrine as a sink — pearls get spent there, and lint clears. ✓' },
  ];

  /* Share hashes. #code= is the original editable link (unchanged, so old
     links keep working); #view= carries the same payload read-only. */
  function shareHash(text, mode) {
    return '#' + (mode === 'view' ? 'view' : 'code') + '=' + encodeShare(text);
  }

  // Returns { mode: 'edit'|'view', code, text }, null when the hash carries no
  // board, and throws (via decodeShare) when a board payload is damaged.
  function parseShareHash(hash) {
    const m = String(hash == null ? '' : hash).match(/(?:^#|[&#])(code|view)=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    return { mode: m[1] === 'view' ? 'view' : 'edit', code: m[2], text: decodeShare(m[2]) };
  }

  return { TEMPLATES, encodeShare, decodeShare, REPLAY_STEPS, shareHash, parseShareHash };
});
