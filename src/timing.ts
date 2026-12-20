import { L } from "./track.ts";
import { botEntries, playerEntry, racePoints, teamStandings } from "./grid.ts";
export function stamp(s: number) {
  if (!Number.isFinite(s) || s < 0) return "—";
  const ms = Math.round(s * 1000);
  return (
    Math.floor(ms / 60000) +
    ":" +
    ((ms % 60000) / 1000).toFixed(3).padStart(6, "0")
  );
}
// Track limits: the first WARNINGS excursions of a session warn, each later one costs PENALTY seconds.
export const WARNINGS = 2,
  PENALTY = 3;
export const penTag = (s: number) => (s ? "PEN +" + s + "s" : "");
export const plus = (s: number) => (s ? " (+" + s + "s)" : "");
class Driver {
  name: string;
  team: typeof playerEntry.team;
  index: number;
  distance = 0;
  t = 0;
  times: number[] = [];
  private positions: number[] = [];
  private arrivals: number[] = [];
  private lastPen = 0;
  get previous() {
    return stamp(this.last) + plus(this.lastPen);
  }
  // Excursions so far, and penalty seconds by the lap they were earned on.
  offs = 0;
  pens: number[] = [];
  get penalty() {
    return this.pens.reduce((a, b) => a + b, 0);
  }
  // Find the last forward crossing of the trailing car's current position.
  // Keep both ends of a stop, so waiting time is never spread over the next straight.
  crossing(s: number) {
    const a = this.positions,
      t = this.arrivals;
    if (s < a[0] || s > this.distance || a.length < 2) return NaN;
    let lo = 0,
      hi = a.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (a[mid] <= s) lo = mid;
      else hi = mid;
    }
    return t[lo] + ((t[hi] - t[lo]) * (s - a[lo])) / (a[hi] - a[lo]);
  }
  splits: number[] = [];
  best = Infinity;
  last = NaN;
  completed = 0;
  constructor({ name, team }: typeof playerEntry, index: number) {
    this.team = team;
    this.name = name;
    this.index = index;
  }
  sample(distance: number, t: number) {
    const a = this.positions,
      arrivals = this.arrivals;
    if (!a.length && t > 0.01) {
      a.push(0);
      arrivals.push(0);
    }
    while (a.length && a[a.length - 1] > distance) {
      a.pop();
      arrivals.pop();
    }
    if (a.length >= 2 && a[a.length - 2] === distance)
      arrivals[arrivals.length - 1] = t;
    else {
      a.push(distance);
      arrivals.push(t);
    }

    const ds = distance - this.distance;
    if (ds > 0) {
      const cross = (s: number) =>
        this.t + ((t - this.t) * (s - this.distance)) / ds;
      for (
        let j = Math.max(0, Math.floor(this.distance / 5) + 1);
        j <= Math.floor(distance / 5);
        j++
      )
        this.times[j] = cross(j * 5);
      while (distance >= ((this.splits.length + 1) * L) / 3) {
        const end = cross(((this.splits.length + 1) * L) / 3);
        this.splits.push(end);
        if (this.splits.length % 3 === 0) {
          this.completed++;
          this.lastPen = this.pens[this.completed - 1] || 0;
          this.last = end - (this.splits.at(-4) || 0) + this.lastPen;
          this.best = Math.min(this.last, this.best);
        }
      }
    }
    this.distance = distance;
    this.t = t;
  }
  get sectors() {
    return [0, 1, 2].map((j) => {
      let idx = this.splits.length - 1;
      idx -= (idx - j + 3) % 3;
      return idx < 0 ? NaN : this.splits[idx] - (this.splits[idx - 1] || 0);
    });
  }
}
export class Timing {
  laps: number;
  me: Driver;
  all: Driver[];
  rows: Driver[];
  // Online races pass the other players in place of the AI grid.
  constructor(laps = 3, rivals = botEntries, self = playerEntry) {
    this.laps = laps;
    this.me = new Driver(self, -1);
    this.all = [this.me, ...rivals.map((entry, i) => new Driver(entry, i))];
    this.rows = [this.me];
  }
  history: number[] = [];
  intervals: number[] = [];
  ahead = "";
  gap = NaN;
  // One excursion beyond track limits. A penalty belongs to the lap in progress,
  // so one earned on the step that crosses the line counts for the lap it ends.
  limits(d = this.me) {
    if (++d.offs <= WARNINGS) return `TRACK LIMITS · WARNING ${d.offs}/${WARNINGS}`;
    d.pens[d.completed] = (d.pens[d.completed] || 0) + PENALTY;
    return `+${PENALTY}s PENALTY`;
  }
  end(d: Driver) {
    return d.splits[this.laps * 3 - 1] + d.penalty;
  }
  sample(t: number, s: number, bots: { s: number }[]) {
    this.me.sample(s, t);
    bots.forEach((b, i) => {
      const driver = this.all[i + 1];
      if (driver.completed < this.laps) driver.sample(b.s, t);
    });
    this.rows = this.all
      .slice(0, bots.length + 1)
      .sort((a, b) =>
        a.completed >= this.laps && b.completed >= this.laps
          ? this.end(a) - this.end(b)
          : b.distance - a.distance,
      );
    // A penalised finisher drops behind cars still running that trail by less than the penalty.
    for (let i = this.rows.length - 2; i >= 0; i--)
      for (let j = i; j + 1 < this.rows.length; j++) {
        const [a, b] = [this.rows[j], this.rows[j + 1]];
        if (
          a.completed < this.laps ||
          b.completed >= this.laps ||
          !(b.t - a.crossing(b.distance) + b.penalty < a.penalty)
        )
          break;
        [this.rows[j], this.rows[j + 1]] = [b, a];
      }
    const pos = this.rows.indexOf(this.me);
    const prev = this.rows[pos - 1];
    this.ahead = prev?.name || "";
    this.gap = prev ? this.diff(prev) : NaN;
    if (t >= this.history.length) {
      this.history.push(pos + 1);
      this.intervals.push(this.gap);
    }
  }
  diff(other: Driver) {
    if (this.me.completed >= this.laps && other.completed >= this.laps)
      return Math.abs(this.end(this.me) - this.end(other));
    const leading = other.distance > this.me.distance ? other : this.me;
    const behind = leading === this.me ? other : this.me;
    if (leading.distance === behind.distance) return 0;
    if (leading.distance - behind.distance >= L) return NaN;
    const gap = Math.max(0, behind.t - leading.crossing(behind.distance));
    // Once the leader has taken the flag, the gap is the classified one.
    return leading.completed >= this.laps
      ? Math.abs(gap + behind.penalty - leading.penalty)
      : gap;
  }
  interval(other: Driver) {
    if (other === this.me) return "YOU";
    const laps = Math.floor(Math.abs(other.distance - this.me.distance) / L);
    if (laps) return laps + (laps === 1 ? " lap" : " laps");
    const gap = this.diff(other);
    if (!Number.isFinite(gap))
      return Math.abs(Math.round(other.distance - this.me.distance)) + " m";
    return Math.abs(gap).toFixed(2) + "s";
  }
  tower() {
    const pos = this.rows.indexOf(this.me);
    const sector = this.me.splits.length % 3;
    const sectors =
      '<div class="sectors">' +
      this.me.sectors
        .map(
          (n, i) =>
            '<div class="' +
            (i === sector ? "active" : "") +
            '">S' +
            (i + 1) +
            "<br>" +
            (Number.isFinite(n) ? n.toFixed(2) : "—") +
            "</div>",
        )
        .join("") +
      "</div>";
    if (this.rows.length < 2) return sectors;
    return (
      sectors +
      this.rows
        .map((r, i) =>
          Math.abs(i - pos) > 2
            ? ""
            : '<div class="entry ' +
              (r === this.me ? "own" : "") +
              `" title="${r.team.name}" style="border-left:4px solid ${r.team.css}"><small>` +
              (i + 1) +
              "</small>" +
              r.name +
              "<span>" +
              (r === this.me
                ? penTag(r.penalty) || "YOU"
                : (i < pos ? "↑ " : "↓ ") + this.interval(r)) +
              "</span></div>",
        )
        .join("")
    );
  }
  private constructors() {
    const body = teamStandings(this.rows)
      .map(({ team, points, drivers }, i) => {
        const cells = drivers.map(
          ({ name, place, points }) =>
            `<td style="text-align:left">${name} · P${place} (${points})</td>`,
        );
        return `<tr class="${team === this.me.team ? "own" : ""}"><td>${i + 1}</td><td style="text-align:left;border-left:4px solid ${team.css}">${team.name}</td>${cells[0]}${cells[1] ?? "<td>—</td>"}<td>${points}</td></tr>`;
      })
      .join("");
    return `<h3>Team standings · ${this.me.completed >= this.laps ? "Race points" : "Projected points"}</h3>
      <table><tr><th>Pos</th><th style="text-align:left">Team</th><th colspan="2" style="text-align:left">Drivers · position (points)</th><th>Pts</th></tr>${body}</table>`;
  }
  report() {
    let race = this.rows.length > 1;
    let points = this.history
      .map((v, i) =>
        [
          (i * 600) / Math.max(1, this.history.length - 1),
          4 + ((v - 1) * 72) / Math.max(1, this.all.length - 1),
        ].join(","),
      )
      .join(" ");
    const gaps = this.intervals.filter(Number.isFinite);
    const maxGap = Math.max(1, ...gaps);
    let path = "",
      drawing = false;
    this.intervals.forEach((n, i) => {
      if (!Number.isFinite(n)) {
        drawing = false;
        return;
      }
      path +=
        (drawing ? "L" : "M") +
        ((600 * i) / Math.max(1, this.intervals.length - 1)).toFixed(1) +
        " " +
        (76 - (n / maxGap) * 72).toFixed(1);
      drawing = true;
    });
    const gapChart =
      race && gaps.length > 1
        ? "<h3>Gap to car ahead · 0–" +
          maxGap.toFixed(2) +
          ' s</h3><svg viewBox="0 0 600 80" width="100%" height="80" preserveAspectRatio="none"><path d="M0 4H600 M0 40H600 M0 76H600" stroke="#ffffff25"/><path d="' +
          path +
          '" fill="none" stroke="#66e8c6" stroke-width="2.5"/></svg><div class="axis">Start <span>' +
          stamp(this.me.t) +
          "</span></div>"
        : "";
    const graph = race
      ? '<h3>Position over time · P1 at top</h3><svg viewBox="0 0 600 80" width="100%" height="80" preserveAspectRatio="none"><path d="M0 4H600 M0 40H600 M0 76H600" stroke="#ffffff25"/><polyline points="' +
        points +
        '" fill="none" stroke="#ff8215" stroke-width="2.5"/></svg>'
      : "";
    const table = race
      ? "<tr><th>Pos</th><th style='text-align:left'>Driver / Team</th><th>Pts</th><th>To you</th><th>Last</th><th>Best</th><th>S1</th><th>S2</th><th>S3</th></tr>" +
        this.rows
          .map(
            (r, i) =>
              '<tr class="' +
              (r === this.me ? "own" : "") +
              '"><td>' +
              (i + 1) +
              `</td><td style="text-align:left;border-left:4px solid ${r.team.css}">${r.name}${r.penalty ? " · " + penTag(r.penalty) : ""}<br><small style="opacity:.8">${r.team.name}</small></td><td>` +
              racePoints(i + 1) +
              "</td><td>" +
              (r === this.me
                ? ""
                : i < this.rows.indexOf(this.me)
                  ? "↑ "
                  : "↓ ") +
              this.interval(r) +
              "</td><td>" +
              r.previous +
              "</td><td>" +
              stamp(r.best) +
              "</td>" +
              r.sectors
                .map(
                  (n) =>
                    "<td>" +
                    (Number.isFinite(n) ? n.toFixed(3) : "—") +
                    "</td>",
                )
                .join("") +
              "</tr>",
          )
          .join("")
      : "";
    const laps = Array.from(
      {
        length: Math.max(
          1,
          Math.ceil(this.me.splits.length / 3),
          this.me.completed +
            Number(
              this.me.distance > this.me.completed * L + 1 ||
                this.me.pens[this.me.completed] > 0,
            ),
        ),
      },
      (_, i) => {
        const start = this.me.splits[i * 3 - 1] || 0;
        const total = this.me.splits[i * 3 + 2] - start;
        return (
          "<tr><td>" +
          (i + 1) +
          "</td>" +
          [0, 1, 2]
            .map(
              (j) =>
                "<td>" +
                stamp(
                  this.me.splits[i * 3 + j] -
                    (this.me.splits[i * 3 + j - 1] || 0),
                ) +
                "</td>",
            )
            .join("") +
          "<td>" +
          stamp(total + (this.me.pens[i] || 0)) +
          plus(this.me.pens[i]) +
          "</td></tr>"
        );
      },
    ).join("");
    return (
      graph +
      gapChart +
      "<h3>Your splits</h3><table><tr><th>Lap</th><th>S1</th><th>S2</th><th>S3</th><th>Total</th></tr>" +
      laps +
      "</table>" +
      (race
        ? "<h3>Classification · ↑ ahead / ↓ behind</h3><table>" +
          table +
          "</table>" +
          this.constructors()
        : "")
    );
  }
}
