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

    // Disjoint horizontal slots [{ x, lo, hi }] for `count` baby helpers of width
    // `mw` around their mother at [motherX, motherX + pw]. Never overlaps mother,
    // any interval in `blocked` (other pets and other helpers), or sibling helpers,
    // while staying as close to mother as possible (alternating left and right flanks).
    function helperSlots(motherX, pw, count, mw, lo, hi, blocked, gap) {
      if (count <= 0) return [];
      const mc = motherX + pw / 2;
      for (const pad of [gap, Math.min(2, gap), 1, 0]) {
        const allBlocked = [{ x0: motherX, x1: motherX + pw }].concat(blocked || []);
        const chosen = [];
        let ok = true;
        for (let k = 0; k < count; k++) {
          const spans = clearSpans(lo, hi, allBlocked.concat(chosen.map((c) => ({ x0: c.x, x1: c.x + mw }))), pad, mw);
          if (!spans.length) { ok = false; break; }
          const wantRight = k % 2 === 1;
          let best = null, bestScore = Infinity;
          spans.forEach((s) => {
            // Closest valid x inside span s to mother's centre.
            const x = s.x1 - mw <= motherX ? s.x1 - mw : s.x0 >= motherX + pw ? s.x0 :
                      Math.max(s.x0, Math.min(s.x1 - mw, mc - mw / 2));
            const c = x + mw / 2;
            const onRight = c >= mc;
            const dist = Math.abs(c - mc);
            // Slight preference for alternating flanks when both sides are equally close to mother.
            const sidePenalty = (onRight !== wantRight && dist < pw * 1.6) ? 6 : 0;
            const score = dist + sidePenalty;
            if (score < bestScore) { bestScore = score; best = { x, span: s }; }
          });
          chosen.push(best);
        }
        if (ok) {
          // Order slots consistently (left-to-right or stable index) and compute safe micro-wander bounds.
          const withBounds = chosen.map((c, idx) => {
            const others = allBlocked.concat(chosen.filter((_, j) => j !== idx).map((o) => ({ x0: o.x, x1: o.x + mw })));
            const spans = clearSpans(lo, hi, others, pad, mw);
            const host = spans.find((s) => c.x >= s.x0 - 0.5 && c.x + mw <= s.x1 + 0.5) || { x0: c.x, x1: c.x + mw };
            // Keep micro-wander tight around `c.x` (at most 5px) so helpers stay close to mother.
            const wLo = Math.max(host.x0, c.x - 5);
            const wHi = Math.min(host.x1 - mw, c.x + 5);
            return { x: c.x, lo: wLo, hi: Math.max(wLo, wHi) };
          });
          return withBounds;
        }
      }
      // Extreme tiny-screen fallback: clamp beside mother without crashing.
      const out = [];
      for (let k = 0; k < count; k++) {
        const dir = k % 2 === 0 ? -1 : 1;
        const tier = Math.floor(k / 2) + 1;
        const raw = dir < 0 ? motherX - tier * (mw + 2) : motherX + pw + (tier - 1) * (mw + 2) + 2;
        const x = fit(raw, mw, lo, hi);
        out.push({ x, lo: x, hi: x });
      }
      return out;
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

    // Next wander X inside [lo, hi] that visibly steps away from curX when room allows.
    function pickWanderX(curX, lo, hi, rand) {
      const a = Math.min(lo, hi), b = Math.max(lo, hi);
      const span = b - a;
      if (span < 3) return fit(curX, 0, a, b);
      const r = rand || Math.random;
      const minStep = Math.min(4, span * 0.35);
      let x = a + r() * span;
      if (Math.abs(x - curX) < minStep) {
        const leftRoom = curX - a, rightRoom = b - curX;
        x = leftRoom >= rightRoom
          ? a + r() * Math.max(0, leftRoom - minStep)
          : curX + minStep + r() * Math.max(0, rightRoom - minStep);
      }
      return Math.max(a, Math.min(b, x));
    }

    // Disjoint flanking slots [{ x, lo, hi }] for `count` helpers around mother,
    // staying inside [zoneLo, zoneHi], clear of mother's palette (body + tag),
    // and giving each helper a small free-wander radius without colliding with
    // mother or sibling helpers.
    function helperFollowSlots(opts) {
      const {
        motherX, pw, tagW = 0, tagShift = 0, count, mw,
        zoneLo, zoneHi, gap = 5, radius = Math.round(mw * 0.85),
        stripLo = zoneLo, stripHi = zoneHi,
      } = opts;
      if (count <= 0) return [];
      const pal = parentPalette(motherX, pw, tagW, stripLo, stripHi, tagShift);
      const leftN = Math.ceil(count / 2), rightN = Math.floor(count / 2);
      const availL = Math.max(0, pal.x0 - gap - zoneLo);
      const availR = Math.max(0, zoneHi - (pal.x1 + gap));
      const unit = mw + gap;
      const maxL = availL >= mw - 1e-6 ? Math.floor((availL + gap + 1e-6) / unit) : 0;
      const maxR = availR >= mw - 1e-6 ? Math.floor((availR + gap + 1e-6) / unit) : 0;

      if (maxL + maxR >= count) {
        let useL = Math.min(leftN, maxL);
        let useR = Math.min(count - useL, maxR);
        useL = Math.min(count - useR, maxL);
        const slots = [];
        if (useL > 0) {
          const needL = useL * mw + (useL - 1) * gap;
          const extraL = Math.max(0, availL - needL);
          const cap = useL > 1 ? Math.round(radius * 0.65) : radius;
          const wR = Math.min(cap, extraL / useL);
          const leftSlots = [];
          let rightEdge = pal.x0 - gap;
          for (let k = 0; k < useL; k++) {
            const hi = rightEdge - mw;
            const lo = Math.max(zoneLo, hi - wR);
            leftSlots.push({ x: hi, lo: Math.min(lo, hi), hi });
            rightEdge = lo - gap;
          }
          leftSlots.reverse();
          slots.push(...leftSlots);
        }
        if (useR > 0) {
          const needR = useR * mw + (useR - 1) * gap;
          const extraR = Math.max(0, availR - needR);
          const cap = useR > 1 ? Math.round(radius * 0.65) : radius;
          const wR = Math.min(cap, extraR / useR);
          let leftEdge = pal.x1 + gap;
          for (let k = 0; k < useR; k++) {
            const lo = leftEdge;
            const hi = Math.min(zoneHi - mw, lo + wR);
            slots.push({ x: lo, lo, hi: Math.max(lo, hi) });
            leftEdge = hi + mw + gap;
          }
        }
        return slots;
      }

      // Tight strip fallback: try avoiding full palette with reduced gap, then body only.
      const palSlots = helperSlots(pal.x0, pal.x1 - pal.x0, count, mw, zoneLo, zoneHi, [], Math.min(2, gap))
        .slice().sort((a, b) => a.x - b.x);
      const palClean = palSlots.every((s, i) =>
        s.x >= zoneLo - 0.5 && s.x + mw <= zoneHi + 0.5 &&
        (s.x + mw <= pal.x0 + 0.5 || s.x >= pal.x1 - 0.5) &&
        (i === 0 || palSlots[i - 1].hi + mw <= s.lo + 0.5));
      if (palClean) return palSlots;

      return helperSlots(motherX, pw, count, mw, zoneLo, zoneHi, [], Math.min(2, gap))
        .slice().sort((a, b) => a.x - b.x);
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
          const pw = s.pw || 44, mw = s.mw || Math.round(pw * 0.4), h = Math.max(0, Math.min(4, s.helpers || 0));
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

    const api = { fit, standY, outside, spreadTags, tagWidth, mergeSpans, clearSpans, freePetSpot, petLaneSpot, petZones, helperSlots, edgeX, parentPalette, pickWanderX, helperFollowSlots };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();
