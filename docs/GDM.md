# GDM 2: Game Design Markup

**Language version 2.0** · implemented by `gdm-board` 0.1

GDM is a plain-text language for planning a game as a graph: areas hold cards (screens, actions, systems, currencies…), arrows connect cards, loops name the cycles players repeat, and assets list the art and sound each feature needs. It looks like CSS so that it is quick to read and write, diffs well in git, and is easy for AI agents to edit.

A `.gdm` file is the single source of truth. The browser board, the board server and the MCP server all read and write it through [`lib/gdm.js`](../lib/gdm.js).

## The idea: write only what matters

GDM borrows two ideas from CSS so that a plan stays short.

1. **Shorthands.** In CSS, `border: 1px solid red` sets three things at once. A GDM card works the same way: `action#fish "Catch fish" shipped @v0.1;` is a whole card on one line.
2. **Inheritance.** An area can carry a status and a milestone, and its cards inherit them. Each card writes only what is different.

Everything else has a default:

| If you leave out | You get |
| --- | --- |
| A title or name | One made from the id: `buy_oil` becomes "Buy oil" |
| A status | The area's status, otherwise `planned` |
| A milestone | The area's milestone, otherwise none |
| An arrow kind | One inferred from the cards: into a currency or reward is `gain`, out of a currency is `spend`, otherwise `flow` |
| An arrow label | No label |
| An arrow that a loop path needs | The arrow is created for you |
| A color | One picked from the palette |

So this is already a valid board:

```css
area#harbor { action#fish; currency#coins; action#buy_oil; }
@loop core { path: fish -> coins -> buy_oil -> fish; }
```

It gives three cards, a loop and three arrows: `fish -gain-> coins -spend-> buy_oil -> fish`.

GDM is **strict about what you do write**. An unknown property, a value of the wrong type, a value over its length limit, an undeclared milestone or an unknown variable is an error, and the board will not save it. The rules keep the file consistent no matter who edits it; they never force you to fill things in.

## A fuller example

```css
@board "Tiny Lighthouse" { desc: "A cozy idle game: keep the light burning"; }

:root { --oil-price: 20 coins; }

@milestone v0.1 "First night" shipped;
@milestone v0.2 "Storms" building;

/* The one loop the whole game is built around. */
@loop core "Keep the light on" #e0a326 {
  path: fish -> coins -> buy_oil -> lamp -> boats -> fish;
}

area#harbor "Harbor" shipped @v0.1 {          /* its cards are shipped, in v0.1 */
  action#fish "Catch fish" {
    ref: src/harbor/fishing.ts, Harbor.cast;
    desc: "Tap the water to cast",
          "Bigger fish bite at night";
  }
  currency#coins;
  action#buy_oil "Buy lamp oil" { desc: "Costs " var(--oil-price) " a barrel"; }
}

area#tower "Lighthouse" {
  system#lamp "The lamp" shipped @v0.1;
  system#boats "Boats come home" shipped @v0.1;
  system#storm "Storm nights" building @v0.2;   // only what differs
}

@arrows {
  storm -reset-> lamp "drains oil";           /* a label is a trailing string */
}

assets#audio "Sounds" {
  sound#splash url("assets/audio/splash.wav") { for: fish; }
}
```

## Reference

### Rules

| Rule | Shorthand header (any order) | Block properties |
| --- | --- | --- |
| `@board` | `"Title"` | `desc` |
| `@milestone <id>` | `"Name"` status | `desc` |
| `@loop <id>` | `"Name"` #color | `path`, `desc` |
| `area#<id>` | `"Name"` #color status @milestone | `desc`, then its cards |
| `assets#<id>` | `"Name"` #color status @milestone | `desc`, then its assets |
| card `type#<id>` | `"Title"` status @milestone | `ref`, `desc`, `notes` |
| asset `kind#<id>` | `"Title"` status @milestone `url("…")` | `for`, `desc`, `notes` |
| `:root` | | `--name: value;` variables |
| `@arrows` | | one arrow or chain per statement |

End a rule with `;`, or follow it with a `{ … }` block. Header values can also be written as properties in the block (`title:`, `name:`, `status:`, `milestone:`, `color:`, `src:`). A property set twice keeps the last value and gives a warning. Rules may appear in any order; the serializer writes them in the order shown above.

- **Card types:** `screen`, `action`, `system`, `currency`, `reward`, `progress`, `social`, `money`, `note`.
- **Asset kinds:** `image`, `sprite`, `sound`, `music`, `font`, `data`, `video`, `other`.
- **Statuses:** `idea`, `planned`, `building`, `shipped`, `cut`. Aliases: `in-progress` and `wip` mean `building`, `done` means `shipped`, `backlog` means `idea`.

### desc: one feature per point

`desc` is a **list**. Each point describes one feature in one short line. Separate points with commas:

```css
desc: "Tap the water to cast",
      "Bigger fish bite at night",
      "Rare fish ×3 coins";
```

A description has at most 12 points of at most 120 characters each. A longer point is rejected with a hint to split it. `notes` is free text for developer notes; several strings on separate lines become separate lines.

### Arrows and loops

```css
@arrows {
  dock -> fish -> sell;                /* chain */
  fish -gain-> coins "market price";   /* single arrow with a label */
}
```

| Arrow | Means |
| --- | --- |
| `->` | Leads to |
| `-gain->` | Earns |
| `-spend->` | Costs |
| `-unlock->` | Unlocks or gates |
| `-boost->` | Boosts or multiplies |
| `-reset->` | Resets |

There is at most one arrow per direction. A label goes on a single arrow, not on a chain.

A loop is declared **once**, as a path: `path: a -> b -> c -> a, x -> y;`. Every arrow along the path joins the loop, and any missing arrow is created (a plain `->` in a path gets an inferred kind). You never tag arrows with loops one by one.

### Variables (optional)

`:root { --oil-price: 20 coins; }`, then use `var(--oil-price)` inside any text. A variable is for a tuning number that shows up in several places: change it once and every text updates. Values are a number with an optional unit (`500 coins`, `30s`, `1.5x`, `15%`), a `#color`, or `"text"`; bare words become text.

### Value types and limits

| Type | Accepts |
| --- | --- |
| Title or name | `"text"`. A title is at most 48 characters and a name at most 40. |
| Label | `"text"`, at most 40 characters |
| milestone | A declared `@milestone` id (lowercase: `v0.4`, `beta-2`, `backlog`), written `@v0.4` in headers |
| color | `#rgb` or `#rrggbb` |
| src | `url("path/file.ext")`, a project-relative file (no leading `/`, no `..`). For frames of a sprite atlas, add `#name`, `#a,b,c` or `#prefix_*`. |
| `for` | Card ids separated by commas |
| `ref` | Project-relative source files and/or `Class.member` symbols, separated by commas |
| `path` | `id -> id -> …` chains separated by commas |
| ids | Letters, digits, `_` or `-`, not starting with a digit. Card ids are unique on the board. |

### Comments

`/* … */` and `// …` comments are part of the document and are **kept when the file is saved**, by the board, the server or the MCP tools:

- A comment on its own line belongs to the rule or declaration that **follows** it and is written back just above it.
- A comment after code on the same line **trails** the rule or declaration on that line (its first or last line) and is written back at the end of that line.
- A comment just before a closing `}` stays at the end of that block; comments at the end of the file stay at the end.

Comments travel with what they describe: rename a card, move it to another area or reorder the file, and its comments go with it. Deleting a card deletes its comments.

The serializer writes a header comment and section headings itself. Comments whose text starts with `Game Design Markup` or with a box-drawing dash `─` are reserved for these and are rewritten on every save, so do not start your own comments that way.

### Errors and warnings

Every problem is reported with a line number. **Errors** block saving: syntax errors, unknown rules or properties, values of the wrong type or over their limits, undeclared milestones, unknown variables or loops, duplicate ids, a label on a chain. **Warnings** do not: a property set twice, an arrow to an unknown card, a second arrow in the same direction (only one is kept), an asset for an unknown card.

## Formal grammar

The grammar below is in [W3C EBNF notation](https://www.w3.org/TR/xml/#sec-notation). Whitespace (spaces, tabs, line breaks) and comments may appear between any two tokens. Keywords and selectors are case-sensitive except status words.

```ebnf
/* ---------- lexical ---------- */
comment       ::= "/*" ( [^*] | "*"+ [^*/] )* "*"+ "/"  |  "//" [^#xA]*
string        ::= '"' ( [^"\#xA] | "\" [^#xA] )* '"'      /* one line; \n is a line break, \" a quote */
url           ::= "url(" ( string | [^)#xA]* ) ")"
var-ref       ::= "var(" var-name ")"
word          ::= [^ #x9#xA#xD{};:,"]+                    /* any run of other characters */
id            ::= [A-Za-z_] [A-Za-z0-9_-]*
milestone-id  ::= [a-z] [a-z0-9.-]*
var-name      ::= "--" [a-z] [a-z0-9-]*
color         ::= "#" hex hex hex ( hex hex hex )?
hex           ::= [0-9a-fA-F]
number        ::= "-"? [0-9]+ ( "." [0-9]+ )?
arrow-op      ::= "->" | "-" kind "->"
kind          ::= "gain" | "spend" | "unlock" | "boost" | "reset"
status        ::= "idea" | "planned" | "building" | "shipped" | "cut"
                | "in-progress" | "wip" | "done" | "backlog"
card-type     ::= "screen" | "action" | "system" | "currency" | "reward"
                | "progress" | "social" | "money" | "note"
asset-kind    ::= "image" | "sprite" | "sound" | "music" | "font" | "data" | "video" | "other"

/* ---------- document ---------- */
document      ::= rule*
rule          ::= board | root | milestone | loop | area | asset-group | arrows

board         ::= "@board" text? end(board-decl)
root          ::= ":root" "{" ( var-name ":" var-value ";" )* "}"
milestone     ::= "@milestone" milestone-id ( text | status )* end(milestone-decl)
loop          ::= "@loop" id ( text | color )* end(loop-decl)
area          ::= "area#" id ( text | color | status | "@" milestone-id )* area-body
asset-group   ::= "assets#" id ( text | color | status | "@" milestone-id )* group-body
arrows        ::= "@arrows" "{" arrow-stmt* "}"

area-body     ::= ";" | "{" ( area-decl | card )* "}"
group-body    ::= ";" | "{" ( area-decl | asset )* "}"
card          ::= card-type "#" id ( text | status | "@" milestone-id )* end(card-decl)
asset         ::= asset-kind "#" id ( text | status | "@" milestone-id | url )* end(asset-decl)
arrow-stmt    ::= id ( arrow-op id )+ text? ( ";" | "{" arrow-decl* "}" )
                  /* text and { } only when there is exactly one arrow-op */

end(D)        ::= ";" | "{" D* "}"          /* a rule ends with ; or a block of declarations D */

/* ---------- declarations ---------- */
board-decl     ::= "title" ":" text ";" | "desc" ":" points ";"
milestone-decl ::= "name" ":" text ";" | "status" ":" status ";" | "desc" ":" points ";"
loop-decl      ::= "name" ":" text ";" | "color" ":" color ";" | "path" ":" path ";" | "desc" ":" points ";"
area-decl      ::= "name" ":" text ";" | "color" ":" color ";" | "status" ":" status ";"
                 | "milestone" ":" milestone-id ";" | "desc" ":" points ";"
card-decl      ::= "title" ":" text ";" | "status" ":" status ";" | "milestone" ":" milestone-id ";"
                 | "ref" ":" code-ref ( "," code-ref )* ";" | "desc" ":" points ";" | "notes" ":" text ";"
asset-decl     ::= "title" ":" text ";" | "status" ":" status ";" | "milestone" ":" milestone-id ";"
                 | "src" ":" url ";" | "for" ":" id ( "," id )* ";" | "desc" ":" points ";" | "notes" ":" text ";"
arrow-decl     ::= "label" ":" text ";" | "loop" ":" id ( "," id )* ";"

/* ---------- values ---------- */
text          ::= ( string | var-ref )+       /* strings on later lines start a new line of text */
points        ::= point ( "," point )*
point         ::= ( string | var-ref )+       /* one line, at most 120 characters; at most 12 points */
path          ::= chain ( "," chain )*
chain         ::= id ( arrow-op id )+
var-value     ::= number word? | color | string | word+
code-ref      ::= word                        /* a project-relative path or a dotted symbol */
```

The grammar fixes the syntax. These rules are checked on top of it:

- Each property may appear at most once per block (a repeat is a warning; the last wins). Header values and block properties set the same fields.
- Length limits: title 48, name 40, label 40 characters; `desc` at most 12 points of 120 characters.
- `@milestone` ids used by cards, assets and areas must be declared; `var(--x)` must be declared in `:root`; loop ids in `loop:` must be declared.
- Ids are unique per kind (cards, areas, loops, asset groups, assets, milestones). Card ids are what arrows, paths and `for:` refer to.
- `src` and `ref` paths are project-relative: no leading `/`, no `..` segment.

## Versioning

The **language** and the **package** are versioned separately.

- **Language version** (this document: GDM 2.0, `major.minor`). A minor version may add rules, properties, card types, asset kinds or statuses; every file that was valid stays valid and means the same. A major version may change or remove syntax. A new major version always ships with a reader for the previous one, and files are migrated on their next save, as GDM 1 files are today.
- **Package version** (`gdm-board`, semver). The language version a package supports is listed in its README and in `CHANGELOG.md`. While the package is `0.x`, the JavaScript API (`lib/gdm.js`, the server and adapter modules) may change between minor versions; the language does not.
- **Detecting the version.** GDM 2 files are recognised by their CSS-style syntax. GDM 1 files (one statement per line, starting with `board "…"` and with no `@board`) are read by the GDM 1 reader, which is lenient (problems are warnings), and are written back as GDM 2. The name `@gdm` is reserved for an explicit version rule in a future major version.

### GDM 1 (legacy)

GDM 1 was a line syntax: `board "Title"`, `milestone v1 "Name" shipped`, `area id "Name" #color`, card lines like `action play "Play" shipped @v1`, `> description` lines, `ref:`, `notes:`, `src:` and `for:` lines, and arrows like `a -gain-> b "label" #loop`. It still opens and is saved as GDM 2.
