  // ---------- the strip: keeping the pets inside it ----------
  // The pure part (where a pet may stand, whether a box is outside) touches no
  // page, so Node can test it: tests/strip.test.js loads this file.
  const StripMath = (function () {
    // v: where a piece of the given size starts. Moved the least that keeps it
    // between lo and hi; centred when it is bigger than the room.
    function fit(v, size, lo, hi) {
      if (hi - lo < size) return lo + (hi - lo - size) / 2;
      return Math.min(hi - size, Math.max(lo, v));
    }
    // Top of a pet standing on the ground: its feet (13/15 down the picture)
    // on the ground's top edge.
    function standY(H, ground, petH) { return H - ground - petH * 13 / 15; }
    // How far a box (x0, y0, x1, y1) sticks out of the bounds (0, 0, W, H):
    // a list of the sides, empty when it is inside (tol pixels of slack).
    function outside(r, W, H, tol) {
      const t = tol || 0, out = [];
      if (r.x0 < -t) out.push("left " + Math.round(-r.x0));
      if (r.x1 > W + t) out.push("right " + Math.round(r.x1 - W));
      if (r.y0 < -t) out.push("top " + Math.round(-r.y0));
      if (r.y1 > H + t) out.push("bottom " + Math.round(r.y1 - H));
      return out;
    }
    // Name tags in a row without covering each other. items: { c: the centre
    // the tag wants (under its pet), w: its width }. The answer is how far to
    // move each tag sideways, in the items' order: none when there is room,
    // and never past lo or hi.
    function spreadTags(items, lo, hi, gap) {
      const order = items.map((_, i) => i).sort((a, b) => items[a].c - items[b].c);
      const left = [];
      order.forEach((i, k) => {
        let x = Math.max(lo, items[i].c - items[i].w / 2);
        if (k) { const j = order[k - 1]; x = Math.max(x, left[j] + items[j].w + gap); }
        left[i] = x;
      });
      for (let k = order.length - 1; k >= 0; k--) {
        const i = order[k];
        let most = hi - items[i].w;
        if (k < order.length - 1) { const j = order[k + 1]; most = Math.min(most, left[j] - gap - items[i].w); }
        left[i] = Math.min(left[i], most);
      }
      return items.map((it, i) => left[i] - (it.c - it.w / 2));
    }
    // The widest a tag may be so n of them fit side by side in room.
    function tagWidth(n, room, gap, max) {
      return n > 1 ? Math.max(24, Math.min(max, (room - gap * (n - 1)) / n)) : max;
    }

    // Merge horizontal intervals [{ x0, x1 }] into sorted non-overlapping spans.
    function mergeSpans(spans) {
      const clean = spans
        .filter((s) => s && Number.isFinite(s.x0) && Number.isFinite(s.x1) && s.x1 > s.x0)
        .map((s) => ({ x0: s.x0, x1: s.x1 }))
        .sort((a, b) => a.x0 - b.x0);
      const out = [];
      clean.forEach((s) => {
        if (!out.length || s.x0 > out[out.length - 1].x1) out.push(s);
        else out[out.length - 1].x1 = Math.max(out[out.length - 1].x1, s.x1);
      });
      return out;
    }

    // Clear horizontal intervals inside [lo, hi] of width at least minW, given
    // blocked intervals expanded by pad on each side.
    function clearSpans(lo, hi, blocked, pad, minW) {
      const merged = mergeSpans((blocked || []).map((b) => ({ x0: b.x0 - pad, x1: b.x1 + pad })));
      const gaps = [];
      let cur = lo;
      merged.forEach((b) => {
        if (b.x0 > cur) {
          const end = Math.min(hi, b.x0);
          if (end - cur >= minW) gaps.push({ x0: cur, x1: end });
        }
        cur = Math.max(cur, b.x1);
      });
      if (hi - cur >= minW) gaps.push({ x0: cur, x1: hi });
      return gaps;
    }

    // A starting X in [lo, hi - pw] for a newly arriving pet, clear of existing
    // pets (boxes: [{ x0, x1 }]). Picks inside the widest clear interval.
    function freePetSpot(boxes, pw, lo, hi, gap, rand) {
      const r = rand || Math.random;
      const maxLo = Math.max(lo, hi - pw);
      if (!boxes || !boxes.length) return lo + r() * (maxLo - lo);
      let gaps = clearSpans(lo, hi, boxes, gap, pw);
      if (!gaps.length) gaps = clearSpans(lo, hi, boxes, 1, pw);
      if (gaps.length) {
        gaps.sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
        const g = gaps[0];
        const pad = Math.min(12, Math.max(0, (g.x1 - g.x0 - pw) * 0.2));
        const a = g.x0 + pad, b = Math.max(a, g.x1 - pw - pad);
        return fit(a + r() * (b - a), pw, lo, hi);
      }
      // Strip is tighter than pw: pick the midpoint of the widest raw gap so settle() spreads them.
      const raw = clearSpans(lo, hi, boxes, 0, 1);
      if (raw.length) {
        raw.sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
        return fit((raw[0].x0 + raw[0].x1 - pw) / 2, pw, lo, hi);
      }
      return fit(lo + r() * (maxLo - lo), pw, lo, hi);
    }

    // A wandering X in [lo, hi - pw] for pet at left-to-right `rank` among `total`
    // pets, staying strictly between its left and right neighbours so pets never
    // walk under or stop on top of each other.
    // lefts / rights: [{ x0, x1, flankL, flankR }]
    function petLaneSpot(opts) {
      const { rank, total, pw, lo, hi, gap, lefts, rights, flankL = 0, flankR = 0, rand } = opts;
      const r = rand || Math.random;
      const room = hi - lo;
      if (room <= pw) return fit(lo, pw, lo, hi);

      let rankLo = lo, rankHi = hi - pw;
      const needed = total * pw + Math.max(0, total - 1) * gap;
      if (total > 1) {
        if (needed <= room) {
          rankLo = lo + rank * (pw + gap);
          rankHi = hi - pw - (total - 1 - rank) * (pw + gap);
        } else {
          const step = (room - pw) / (total - 1);
          rankLo = rankHi = lo + rank * step;
        }
      }

      let hardLo = lo, hardHi = hi - pw;
      let softLo = lo + flankL, softHi = hi - pw - flankR;
      (lefts || []).forEach((o) => {
        hardLo = Math.max(hardLo, o.x1 + gap);
        softLo = Math.max(softLo, o.x1 + gap + (o.flankR || 0) + flankL);
      });
      (rights || []).forEach((o) => {
        hardHi = Math.min(hardHi, o.x0 - gap - pw);
        softHi = Math.min(softHi, o.x0 - gap - pw - (o.flankL || 0) - flankR);
      });

      const a = Math.max(hardLo, rankLo), b = Math.min(hardHi, rankHi);
      if (a <= b) {
        const sa = Math.max(a, softLo), sb = Math.min(b, softHi);
        if (sa <= sb) return sa + r() * (sb - sa);
        return a + r() * (b - a);
      }
      // A neighbour is crowding our rank slot: stay clear of neighbours if possible,
      // nudging toward [rankLo, rankHi] so everyone separates without crossing.
      if (hardLo <= hardHi) {
        return hardHi < rankLo ? hardHi : hardLo > rankHi ? hardLo : (hardLo + hardHi) / 2;
      }
      return Math.max(rankLo, Math.min(rankHi, (hardLo + hardHi) / 2));
    }

    // Offscreen X just past the nearest side of a strip of width W.
    function edgeX(x, w, W, margin) {
      const pad = margin == null ? 20 : margin;
      return x + w / 2 < W / 2 ? -w - pad : W + pad;
    }

    // Horizontal footprint [x0, x1] covering a parent's body and its name tag.
    function parentPalette(motherX, pw, tagW, lo, hi, tagShift) {
      let x0 = motherX, x1 = motherX + pw;
      if (tagW > 0) {
        const raw = motherX + pw / 2 - tagW / 2 + (tagShift || 0);
        const tx0 = lo != null && hi != null ? fit(raw, tagW, lo, hi) : raw;
        x0 = Math.min(x0, tx0);
        x1 = Math.max(x1, tx0 + tagW);
      }
      return { x0, x1 };
    }

    // How much to shrink every helper so all of them fit beside their pets:
    // 1 when there is room, never under `min`. petsW is the room the pets need.
    function helperScale(room, petsW, count, mw, gap, min) {
      if (count <= 0) return 1;
      const each = (room - petsW) / count - gap;
      return Math.max(min, Math.min(1, Math.floor(each / mw * 20) / 20));
    }

    // Standing places for `count` helpers, left to right, spread over the free
    // room on both sides of `body` ({ x0, x1 }). When they can't all fit they
    // overlap evenly, so every one still shows.
    function helperRow(count, mw, zoneLo, zoneHi, body, gap) {
      const sides = [[zoneLo, body.x0 - gap], [body.x1 + gap, zoneHi]].filter((r) => r[1] - r[0] >= mw - 1e-6);
      if (!sides.length) sides.push([zoneLo, Math.max(zoneLo + mw, zoneHi)]);
      const fits = sides.map((r) => Math.floor((r[1] - r[0] + gap + 1e-6) / (mw + gap)));
      const total = sides.reduce((a, r) => a + r[1] - r[0], 0);
      let nL = sides.length > 1 ? Math.round(count * (sides[0][1] - sides[0][0]) / total) : count;
      if (sides.length > 1 && fits[0] + fits[1] >= count) nL = Math.max(count - fits[1], Math.min(fits[0], nL));
      const out = [];
      sides.forEach((r, i) => {
        const n = i ? count - nL : nL, span = r[1] - r[0] - mw;
        for (let k = 0; k < n; k++) out.push(r[0] + span * (k + .5) / n);
      });
      // evenly spread by centre, but use the ends too when it is tight
      let at = 0;
      sides.forEach((r, i) => {
        const n = i ? count - nL : nL, span = r[1] - r[0] - mw;
        if (n > 1 && span / n < mw + gap) for (let k = 0; k < n; k++) out[at + k] = r[0] + span * k / (n - 1);
        at += n;
      });
      return out;
    }

    // Where each helper should stand now. xs: where each one is or is heading
    // (null for a new one). A helper in a good place keeps it; one that is
    // outside the zone, under its pet or on a sibling goes to the nearest free
    // place. With no free place left, everyone lines up in a row.
    function helperSettle(opts) {
      const { xs, mw, zoneLo, zoneHi, body, gap } = opts;
      const box = (x) => ({ x0: x, x1: x + mw });
      const out = xs.map(() => null);
      xs.forEach((x, i) => {
        if (x == null || x < zoneLo - .5 || x + mw > zoneHi + .5) return;
        if (x + mw > body.x0 + .5 && x < body.x1 - .5) return;
        if (out.some((o) => o != null && Math.abs(o - x) < mw - .5)) return;
        out[i] = x;
      });
      for (let i = 0; i < xs.length; i++) {
        if (out[i] != null) continue;
        const taken = [body].concat(out.filter((o) => o != null).map(box));
        const want = xs[i] == null ? (body.x0 + body.x1 - mw) / 2 : xs[i];
        const places = clearSpans(zoneLo, zoneHi, taken, gap, mw).map((r) => Math.max(r.x0, Math.min(r.x1 - mw, want)));
        if (!places.length) {
          const row = helperRow(xs.length, mw, zoneLo, zoneHi, body, gap);
          const mid = (body.x0 + body.x1) / 2;
          const order = xs.map((x, k) => k).sort((a, b) => (xs[a] == null ? mid : xs[a]) - (xs[b] == null ? mid : xs[b]) || a - b);
          order.forEach((k, r) => { out[k] = row[r]; });
          return out;
        }
        out[i] = places.reduce((a, x) => (Math.abs(x - want) < Math.abs(a - want) ? x : a));
      }
      return out;
    }

    // The next place a helper walks to by itself: anywhere free in the zone, on
    // either side of its pet, away from where it stands. null when all is taken.
    function helperRoam(opts) {
      const { x, others, mw, zoneLo, zoneHi, body, gap, rand } = opts;
      const r = rand || Math.random;
      const taken = [body].concat(others.map((o) => ({ x0: o, x1: o + mw })));
      const ranges = [];
      clearSpans(zoneLo, zoneHi, taken, gap, mw).forEach((s) => {
        const a = s.x0, b = s.x1 - mw;
        // leave out what is closer than half a step: a walk should be seen
        [[a, Math.min(b, x - mw / 2)], [Math.max(a, x + mw / 2), b]].forEach((p) => { if (p[1] >= p[0]) ranges.push(p); });
      });
      if (!ranges.length) return null;
      let at = r() * ranges.reduce((a, p) => a + p[1] - p[0] + 1, 0);
      for (const p of ranges) {
        const w = p[1] - p[0] + 1;
        if (at < w) return Math.min(p[1], p[0] + at);
        at -= w;
      }
      return ranges[ranges.length - 1][1];
    }

    // Partition [lo, hi] into N disjoint horizontal territories, one per pet
    // (specs in left-to-right order: [{ pw, helpers, mw, padL, padR }]), separated by petGap.
    // Returns [{ zoneLo, zoneHi, minX, maxX, flankL, flankR, helperGap }] so every
    // pet and its flanking helpers stay strictly inside their own territory and can
    // never overlap another pet or another pet's helpers.
    function petZones(specs, lo, hi, petGap, helperGap) {
      const n = specs.length;
      if (!n) return [];
      const room = Math.max(0, hi - lo);
      let pGap = petGap == null ? 12 : petGap;
      let hGap = helperGap == null ? 5 : helperGap;

      const calc = (pg, hg, usePad) => {
        const items = specs.map((s) => {
          const pw = s.pw || 44, mw = s.mw || Math.round(pw * 0.4), h = Math.max(0, s.helpers || 0);
          const leftN = Math.ceil(h / 2), rightN = Math.floor(h / 2);
          const pL = usePad && leftN > 0 ? Math.max(0, s.padL || 0) : 0;
          const pR = usePad && rightN > 0 ? Math.max(0, s.padR || 0) : 0;
          const flankL = leftN * (mw + hg) + pL, flankR = rightN * (mw + hg) + pR;
          return { pw, mw, h, leftN, rightN, flankL, flankR, minW: pw + flankL + flankR, weight: 1 + h * 0.35 };
        });
        const totalNeed = items.reduce((a, it) => a + it.minW, 0) + Math.max(0, n - 1) * pg;
        return { items, totalNeed, pg, hg };
      };

      let plan = calc(pGap, hGap, true);
      if (plan.totalNeed > room) plan = calc(Math.min(6, pGap), Math.min(3, hGap), true);
      if (plan.totalNeed > room) plan = calc(Math.min(6, pGap), Math.min(3, hGap), false);
      if (plan.totalNeed > room) plan = calc(2, 1, false);

      const { items, totalNeed, pg, hg } = plan;
      if (totalNeed <= room) {
        const extra = room - totalNeed;
        const wSum = items.reduce((a, it) => a + it.weight, 0) || n;
        let cur = lo;
        return items.map((it, i) => {
          const w = it.minW + extra * (it.weight / wSum);
          const zoneLo = cur;
          const zoneHi = i === n - 1 ? hi : cur + w;
          cur = zoneHi + pg;
          const minX = zoneLo + it.flankL;
          const maxX = Math.max(minX, zoneHi - it.flankR - it.pw);
          return { zoneLo, zoneHi, minX, maxX, flankL: it.flankL, flankR: it.flankR, helperGap: hg };
        });
      }

      // Ultra-tight fallback (e.g. 6 pets + many helpers on a 320px screen):
      // still guarantee disjoint mother bodies first, sharing whatever flank room remains.
      const bodyNeed = items.reduce((a, it) => a + it.pw, 0) + Math.max(0, n - 1) * 2;
      if (bodyNeed <= room) {
        const extra = room - bodyNeed;
        const flankSum = items.reduce((a, it) => a + it.flankL + it.flankR, 0);
        let cur = lo;
        return items.map((it, i) => {
          const wantFlank = it.flankL + it.flankR;
          const bonus = flankSum > 0 ? extra * (wantFlank / flankSum) : extra / n;
          const w = it.pw + bonus;
          const zoneLo = cur;
          const zoneHi = i === n - 1 ? hi : cur + w;
          cur = zoneHi + 2;
          const scale = wantFlank > 0 ? Math.min(1, bonus / wantFlank) : 0;
          const fL = it.flankL * scale, fR = it.flankR * scale;
          const minX = zoneLo + fL;
          const maxX = Math.max(minX, zoneHi - fR - it.pw);
          return { zoneLo, zoneHi, minX, maxX, flankL: fL, flankR: fR, helperGap: 1 };
        });
      }

      const step = n > 1 ? Math.max(0, (room - items[0].pw) / (n - 1)) : 0;
      return items.map((it, i) => {
        const x = lo + i * step;
        return { zoneLo: x, zoneHi: x + it.pw, minX: x, maxX: x, flankL: 0, flankR: 0, helperGap: 1 };
      });
    }

    const api = { fit, standY, outside, spreadTags, tagWidth, mergeSpans, clearSpans, freePetSpot, petLaneSpot, petZones, edgeX, parentPalette, helperScale, helperRow, helperSettle, helperRoam };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();
