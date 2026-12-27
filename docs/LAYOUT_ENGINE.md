# Reactive Layout Engine — Mathematical & Algorithmic Specification

The **Reactive Layout Engine** is the core subsystem of the application. Instead of storing hundreds of static templates, it generates **exact, zero-crop, balanced compositions** for any set of photos using a **binary slice tree (layout tree)** combined with a closed-form aspect-ratio solver.

All geometry inside the engine is **pure, deterministic, and side-effect free** — it runs identically in the renderer (live preview), in worker threads (Auto-Generate & scoring), and in the export pipeline (full-resolution rendering).

---

## 1. Coordinate System & Spread Geometry

Every spread operates in **physical millimeters (`mm`)** internally (eliminating floating-point drift when toggling UI units between `in`, `cm`, `mm`, and `px`):

- `1 in = 25.4 mm`
- `px = round(mm * dpi / 25.4)` (conversion happens **only** at rasterization/export or UI display time)

### Spread Zones

```text
+--------------------- trimWidth + 2*bleed ---------------------+
| bleed                                                           |
|  +----------------------- trimWidth -------------------------+  |
|  |  outerMargin (Expand mode: 0mm to bleed!)                 |  |
|  |  +----------------- contentBox (left/right) -----------+  |  |
|  |  |     safeZone      |     gutter     |    safeZone    |  |  |
|  |  |   +-----------+   |   <--gW-->     |   +---------+  |  |  |
|  |  |   |           |   |       :        |   |         |  |  |  |
|  |  |   +-----------+   |       :        |   +---------+  |  |  |
|  |  +-------------------+-------+--------+----------------+  |  |
|  +-----------------------------------------------------------+  |
+-----------------------------------------------------------------+
```

| Field | Definition | Typical Default (12×36" flush-mount) |
| --- | --- | --- |
| `trimWidth`, `trimHeight` | Final cut spread size (`mm`) | `914.4 × 304.8 mm` (`36 × 12 in`) |
| `bleed` | Extra edge trimmed by lab (`mm`, per side) | `3.175 mm` (`0.125 in`) |
| `gutterWidth` | Fold danger band centered at `x = trimWidth / 2` | `12.7 mm` (`0.5 in` total, `±6.35 mm`) |
| `safeMargin` | Inner margin inside trim where text/faces stay safe | `12.7 mm` (`0.5 in`) |
| `margins` | `{ top, right, bottom, left }` white border around layout (`mm`) | `15 mm` uniform (linked) or per-side |
| `gap` | Spacing between adjacent photos (`mm`) | `4 mm` |
| `dpi` | Export pixel density | `300 DPI` |

### Sheet Split vs. Full Spread

- **`sheetSplit = false` (Full Panoramic):** One layout root covers `[0, trimWidth] × [0, trimHeight]` minus `margins`. Optionally warns if a photo center or text box intersects the gutter band.
- **`sheetSplit = true` (Split Sheet):** Two **independent** layout roots:
  - Left page: `[0, trimWidth/2]` minus `leftMargins` (inner margin respects gutter clearance).
  - Right page: `[trimWidth/2, trimWidth]` minus `rightMargins`.
  - When `marginsLinked = true`, editing `top/right/bottom/left` mirrors across both halves (with `inner`/`outer` symmetry toggle: `left.right ↔ right.left` and `left.left ↔ right.right`).

### Layout Style Mode: `Fit` vs. `Expand`

Directly modeling PixThari's two global layout modes:

| Mode | Outer Boundary | Gutter Behavior | Visual Result |
| --- | --- | --- | --- |
| **`fit`** | Layout tree fits **inside** `trimBox - margins` (with clean uniform whitespace border) | Gap respected; when split, both halves stay inside their page margins | Classic gallery border around clean photo grid |
| **`expand`** | Outer edges of the solved layout extend to `trimBox + bleed` (effective outer margin = `0` into bleed) | Optional `gap = 0` or user gap; photos bleed cleanly off paper edges | Full-bleed editorial magazine look |

> **Zero-crop invariant in `expand` mode:** If the natural combined aspect ratio of the photo tree differs from the full bleed box, the solver picks one of two explicit behaviors controlled by `expandPolicy`:
> 1. `center_inside_bleed` (default, strict zero-crop): touches at least one pair of opposite bleed edges while keeping the other axis centered with balanced background or auto-widened margin.
> 2. `minimal_bleed_crop` (opt-in, max 5% edge trim): trims only tiny slivers (or face-safe bias) so all 4 outer edges reach full bleed. Never enabled silently!

---

## 2. Core Data Structure: Binary Slice Tree

A reactive layout for $n$ photos is a **strict binary tree** where:
- Every **leaf** is a single photo $i$ with intrinsic orientation-corrected aspect ratio $a_i = \frac{w_i}{h_i}$ (EXIF orientation already applied!).
- Every **internal node** is either:
  - **`H` (Horizontal Split / Stacked rows):** child `A` on top, child `B` on bottom, separated by `gap` vertically.
  - **`V` (Vertical Split / Side-by-side columns):** child `A` on left, child `B` on right, separated by `gap` horizontally.

```ts
export type SplitAxis = 'H' | 'V';

export type LayoutNode =
  | {
      kind: 'leaf';
      id: string;
      photoId: string;
      aspect: number; // width / height after EXIF rotation & optional user crop
    }
  | {
      kind: 'split';
      id: string;
      axis: SplitAxis; // 'V' = side-by-side, 'H' = stacked
      first: LayoutNode;
      second: LayoutNode;
    };

export interface Rect {
  x: number; // mm relative to trim origin (bleed is negative coords)
  y: number; // mm
  w: number; // mm
  h: number; // mm
}
```

### Exact Zero-Crop Aspect Ratio Reduction (Bottom-Up)

Every node has an **exact combined aspect ratio** $A(node)$ when laid out with **zero cropping** and equal height (for `V`) or equal width (for `H`). Ignoring gap for the pure ratio step first, then accounting for gap exactly via a 1D linear adjustment:

**Gap-free recurrence:**
- Leaf: $A(\text{leaf}) = a_i$
- Vertical split (`V`, same height $h$, widths $w_1 + w_2 = (A_1 + A_2)h$):
  $$A(V(N_1, N_2)) = A(N_1) + A(N_2)$$
- Horizontal split (`H`, same width $w$, heights $h_1 + h_2 = w(\frac{1}{A_1} + \frac{1}{A_2})$):
  $$A(H(N_1, N_2)) = \frac{1}{\frac{1}{A(N_1)} + \frac{1}{A(N_2)}} = \frac{A(N_1) \cdot A(N_2)}{A(N_1) + A(N_2)}$$

### Exact Gap-Aware Solver (Closed-Form Linear System)

A naive implementation subtracts `gap` *after* solving proportions, causing slight aspect distortion or misaligned outer edges. Instead, every node's width $w(h)$ is an **affine function of height $h$**, and vice versa:

For any node $N$, when rendered with **zero cropping**, its exact outer bounding box satisfies:

$$w_N = \alpha_N \cdot s_N + \beta_N, \qquad h_N = \gamma_N \cdot s_N + \delta_N$$

or equivalently (even simpler to compose), represent each node's **exact intrinsic size as a function of one scale parameter**:
- **Even cleaner (2D linear invariant):** Every node stores linear coefficients mapping height $h \to w$ *only* when all leaf heights inside a `V` subtree match — with arbitrary nested `H`/`V` and constant pixel/mm gaps $g$, the relationship between outer width $W$ and outer height $H$ is **still strictly affine**:

$$W = p_N \cdot H + q_N$$

**Proof by induction (exact, $O(n)$ per tree!):**
1. **Leaf** with aspect ratio $a$:
   $$W = a \cdot H + 0 \implies (p, q) = (a, 0)$$
2. **Vertical split `V(A, B)`** sharing exact height $H$ with horizontal gap $g$:
   $$W = W_A(H) + g + W_B(H) = (p_A + p_B)H + (q_A + q_B + g)$$
   $$\implies (p, q) = (p_A + p_B,\; q_A + q_B + g)$$
3. **Horizontal split `H(A, B)`** sharing exact width $W$ with vertical gap $g$:
   Invert $W = p_i H_i + q_i \implies H_i = \frac{W - q_i}{p_i}$. Sum heights plus gap:
   $$H = H_A + H_B + g = \left(\frac{1}{p_A} + \frac{1}{p_B}\right) W - \left(\frac{q_A}{p_A} + \frac{q_B}{p_B} - g\right)$$
   Solve back for $W$ in terms of $H$:
   $$p = \frac{1}{\frac{1}{p_A} + \frac{1}{p_B}}, \qquad q = p \cdot \left(\frac{q_A}{p_A} + \frac{q_B}{p_B} - g\right)$$

**Fit into target container $(C_x, C_y, C_w, C_h)$ (strictly zero-crop, exact flush edges & exact gaps):**

1. Compute candidate outer height if width-constrained:
   $$H_{\text{byW}} = \frac{C_w - q_{\text{root}}}{p_{\text{root}}}$$
2. If $H_{\text{byW}} \le C_h$: set $H = H_{\text{byW}}$, $W = C_w$ (touches left & right exactly; vertically centered).
   Else: set $H = C_h$, $W = p_{\text{root}} \cdot C_h + q_{\text{root}}$ (touches top & bottom exactly; horizontally centered).
3. Degenerate guard: if $H \le 0$ or $W \le 0$ (e.g. gap too large for container), clamp `effectiveGap = min(gap, maxSafeGap)` and re-solve once, raising a layout warning if clamped.
4. **Top-down pass (`layoutRect(node, x, y, W, H)`):**
   - Leaf: emit `{ x, y, w: W, h: H }` (guaranteed $|W/H - a| < 10^{-9}$!).
   - `V(A, B)`: `wA = pA * H + qA`, `wB = W - g - wA`. Recurse into `(x, y, wA, H)` and `(x + wA + g, y, wB, H)`.
   - `H(A, B)`: `hA = (W - qA) / pA`, `hB = H - g - hA`. Recurse into `(x, y, W, hA)` and `(x, y + hA + g, W, hB)`.

**Why this matters:**
- **Zero cropping** down to floating-point precision ($10^{-9}$).
- **Exact constant gap `g`** between every adjacent sibling edge at every nesting depth (never scales thicker or thinner with photo size!).
- **Outer edges align mathematically** with zero jitter or sub-pixel gaps.
- **$O(n)$ runtime:** solving 100 candidate trees for an 8-photo spread takes `< 0.5 ms` in TypeScript.

---

## 3. Candidate Generation & Enumeration

For $n$ photos on a spread (practical wedding spread range: $n \in [1, 12]$, sweet spot $1\text{–}6$):

| Photo Count $n$ | Strategy | Candidate Cap |
| --- | --- | --- |
| `1` | Single hero leaf (centered or full-bleed) | 1 |
| `2` | `V(1,2)`, `H(1,2)` + swapped orders (with aspect-friendly pruning) | 4 |
| `3` | All balanced & hero+pair trees (`V(1, H(2,3))`, `H(1, V(2,3))`, `V(1, V(2,3))`, etc.) | ~24 |
| `4` | Grid `H(V,V)`/`V(H,H)`, hero + 3-strip, 2-row asymmetric splits | ~60 |
| `5–6` | Beam-searched recursive splits + common editorial archetypes (1 hero + grid, 2+3, 3+2, 2+4, 3+3) | ~120 |
| `7–12` | Recursive aspect-guided partitioning (rows/columns matching spread ratio) with randomized shuffle variants | ~120 |

### Editorial Archetype Patterns (Seeded First for High Aesthetic Quality)

Rather than trusting blind random trees alone, always include canonical wedding-album patterns before random/beam trees:
- **Hero + Side Stack:** 1 tall portrait or hero landscape paired with 2–4 detail shots.
- **Triptych / Strip:** 3 equal-height verticals across a panoramic spread (`V(1, V(2, 3))`).
- **Editorial Grid:** Two balanced rows where sum of row aspects roughly matches spread aspect.
- **Asymmetric Storyboard:** Large anchor photo spanning left page, tight balanced cluster on right page.

### Order Preservation vs. Shuffle

- **Story Order Mode (default for Auto-Generate):** Keeps chronological order strictly left-to-right / top-to-bottom within small tolerance (allows local swap inside a pair if it produces a drastically better aspect fit).
- **Shuffle Mode (Manual toolbar `R`):** Cycles deterministically through **scored, deduplicated** candidates (ordered by `(score DESC, canonicalHash)`). Storing `shuffleSeed` guarantees reproducible layouts.
- **Deduplication:** Canonicalize each tree's rendered rectangle signature (quantized to `0.5 mm`) so two algebraically equivalent trees (e.g. `V(V(a,b), c)` vs `V(a, V(b,c))`) never waste a shuffle slot!

---

## 4. Composition Scoring Function

Every candidate tree (solved into exact rectangles) is scored in $[0, 100]$:

$$S = w_{\text{fill}} \cdot S_{\text{fill}} + w_{\text{bal}} \cdot S_{\text{bal}} + w_{\text{prom}} \cdot S_{\text{prom}} + w_{\text{gut}} \cdot S_{\text{gut}} + w_{\text{var}} \cdot S_{\text{var}} - P_{\text{tiny}}$$

| Term | Weight | Formula / Intuition |
| --- | --- | --- |
| $S_{\text{fill}}$ (Whitespace efficiency) | `0.35` | Ratio of total photo+gap area to container area, peaking around `0.85–1.00` (penalizes huge awkward empty bars when `W × H` mismatches container aspect). |
| $S_{\text{bal}}$ (Visual balance) | `0.20` | Left vs. right and top vs. bottom visual mass balance (area-weighted center of mass distance from container center). |
| $S_{\text{prom}}$ (Hero prominence) | `0.15` | Rewards giving higher-rated (`favorite` / `pick`) photos larger relative area than supporting detail photos; neutral when all equal. |
| $S_{\text{gut}}$ (Gutter safety) | `0.15` | In **unsplit** spreads, penalizes placing a photo's center near the center crease or splitting a portrait face across `x = trimWidth/2`. Clean pass = `1.0`. |
| $S_{\text{var}}$ (Editorial variety) | `0.15` | Penalizes repeating the exact same tree archetype on consecutive spreads (discourages monotonous grids across a 40-spread wedding book). |
| $P_{\text{tiny}}$ (Min-size penalty) | penalty | Heavy penalty if any photo falls below minimum printable size (default `35 mm` short side) or drops effective resolution below `warnDpi` (`200 DPI`). |

> **All weights live in a single typed config object** (`DEFAULT_SCORING_WEIGHTS`) so we can tune aesthetics via snapshot tests without touching solver logic.

---

## 5. Multi-Chapter Dynamic Programming Pagination (Auto-Generate)

Given an album's target total spread count $K$, optional per-chapter constraints `[minSpreads, maxSpreads, targetSpreads]`, and **locked chapters / locked spreads**:

1. **Subtract locked capacity:**
   - Locked spreads keep their exact photos and trees.
   - Locked chapters reserve their exact spread count.
   - Remaining photos in each unlocked chapter form ordered sequences $P_c = [p_1, \dots, p_{m_c}]$.
2. **Allocate spreads per unlocked chapter** (if not user-fixed):
   - Proportional to photo count weighted by chapter priority, respecting `[minSpreads, maxSpreads]` and `maxPhotosPerSpread` (default `6`, configurable `1–10`), adjusted by largest-remainder method so $\sum k_c = K_{\text{free}}$.
3. **Partition each chapter's photo sequence into $k_c$ contiguous spreads (1D Dynamic Programming):**
   - State: `dp[j][s]` = minimum cost to place photos `0..j-1` into exactly `s` spreads.
   - Transition: try placing photos `i..j-1` (where `1 <= j - i <= maxPhotosPerSpread`) as one spread; cost = `100 - bestLayoutScore(P_c[i..j-1], prevArchetype) + countPenalty(j - i)`.
   - `countPenalty` keeps photo density rhythmic (mixing 1–2 photo hero spreads with 3–5 photo story spreads rather than putting 4 photos on every single page).
   - **Time-burst affinity bonus:** Slightly favors keeping photos shot within e.g. `10–30 s` of each other on the same spread!
4. **Backtrack** to get optimal spread slices, then run **one fast second pass** evaluating `sheetSplit` / `gutter` warnings and archetype deduplication across adjacent spreads.

---

## 6. Interactive Editing Operations

| Operation | Exact Tree Manipulation |
| --- | --- |
| **Add photo to spread** | Insert leaf by splitting the hovered target slot along the axis yielding higher `S_fill` (left/right/top/bottom drop zones), then re-solve tree. |
| **Remove photo** | Delete leaf and collapse its parent split to the surviving sibling; re-solve tree. |
| **Swap two photos** | Exchange `photoId` + `aspect` between two leaf nodes in-place; re-solve tree. |
| **Drag photo to new edge** | Remove leaf from old parent (collapse), insert next to target leaf along hovered edge (`N`/`S`/`E`/`W` indicator). |
| **Flip split axis** | Toggle internal split node `'H' ↔ 'V'` directly; re-solve tree. |
| **Resize boundary (Reactive)** | Optional future enhancement: promote a leaf to explicit custom crop ratio inside Free Mode, OR convert single-spread layout into **split ratio weights** while preserving global margins/gaps. |
| **Switch to Free Mode** | Freeze current solved `Rect` coordinates directly onto each photo element (`x, y, w, h, rotation: 0, zIndex`). Unlocks arbitrary drag, resize, rotate, overlap, non-zero inner crop, and text layers. |
| **Switch Free → Reactive** | Rebuilds a fresh reactive slice tree from the spread's current photos (ordered by current canvas center `(y, x)`), showing a confirmation if custom crops/rotations/overlaps will be cleared. Text elements persist as an overlay layer. |

---

## 7. Optional Face-Aware Cropping (Opt-In Only)

- Default behavior is **strict zero-crop** (`crop = { x: 0, y: 0, w: 1, h: 1 }`).
- Only when the user **explicitly enables** *Allow light crop* (e.g. `maxCropPct = 8%`) or *Full-bleed cover crop*:
  - Face bounding boxes (detected lazily by optional MediaPipe worker and cached in SQLite `photos.faces_json`) act as **protected regions**.
  - Crop window maximizes intersection with the union of face boxes (expanded by `15%` head/shoulder margin).
  - If a target aspect ratio would slice any protected face box, the solver rejects that crop and falls back to zero-crop letterboxing / lower-ranked layout candidate.

---

## 8. Unit-Test Verification Vectors

Before building complex UI, the engine package (`packages/layout-engine`) must pass deterministic Vitest assertions on:

1. **Zero-crop invariant:** For 1,000 random trees ($n = 1\dots 10$), every solved leaf satisfies `Math.abs(rect.w / rect.h - leaf.aspect) < 1e-6`.
2. **Exact gap invariant:** Every pair of adjacent siblings separated by split axis `V` has `second.x - (first.x + first.w) === gap` (within `1e-6`), and analogously for `H`.
3. **Container containment:** Every leaf rectangle lies strictly within `contentBox` (`±1e-6`) with at least one axis touching both opposing container edges exactly.
4. **Add → Undo / Remove roundtrip:** Removing a leaf then reinserting at its original edge restores identical tree structure and geometry.
5. **Determinism:** Calling `solveSpread(photos, config, seed)` twice returns byte-identical JSON.
6. **Extreme aspects:** Handles `3:1` panoramas, `1:3` tall strips, `1:1` squares, and mixed `3:2` + `2:3` wedding sets without `NaN`, negative sizes, or infinite loops.
7. **Lock protection:** Auto-Generate never mutates a locked spread's `nodes` or a locked chapter's spread slice.
8. **Split-sheet symmetry:** With `sheetSplit = true` and `marginsLinked = true`, left and right content boxes mirror cleanly across `trimWidth / 2`.
9. **Performance:** Auto-generating a 40-spread, 180-photo album completes in `< 150 ms` on a single CPU thread.
