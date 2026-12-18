import { team as papaya } from "./brand/index.ts";

function constructorTeam(name: string, color: number) {
  return { name, color, css: "#" + color.toString(16).padStart(6, "0") };
}
export const teams = {
  papaya: constructorTeam(papaya, 0xff7603),
  mistral: constructorTeam("Mistral", 0x4895ff),
  astral: constructorTeam("Astral", 0xb083ff),
  falco: constructorTeam("Falco", 0xf03445),
  orion: constructorTeam("Orion", 0x19d8c1),
  vektor: constructorTeam("Vektor", 0xf9e72b),
  summit: constructorTeam("Summit", 0xe8edf1),
  sakura: constructorTeam("Sakura", 0xff72c6),
  riva: constructorTeam("Riva", 0x58d04a),
  north: constructorTeam("Northstar", 0x72ddff),
};
export const playerEntry = { name: "Morris", team: teams.papaya };
export const playerNumber = 27;

// The bot index is stable across the car renderer, lap timing and team scores.
// The first bot starts directly ahead of the player, the final bot on pole.
export const botEntries = [
  { name: "Marin", team: teams.mistral },
  { name: "Varga", team: teams.astral },
  { name: "Ishida", team: teams.sakura },
  { name: "Duarte", team: teams.vektor },
  { name: "Bellini", team: teams.falco },
  { name: "Walsh", team: teams.summit },
  { name: "Lund", team: teams.north },
  { name: "Costa", team: teams.riva },
  { name: "Navarro", team: teams.orion },
  { name: "Aoki", team: teams.sakura },
  { name: "Novak", team: teams.astral },
  { name: "Morel", team: teams.mistral },
  { name: "Kim", team: teams.north },
  { name: "Braun", team: teams.vektor },
  { name: "Reis", team: teams.orion },
  { name: "Hale", team: teams.papaya },
  { name: "Singh", team: teams.summit },
  { name: "Vidal", team: teams.riva },
  { name: "Rossi", team: teams.falco },
];
export const botColors = botEntries.map((entry) => entry.team.color);
const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export function racePoints(place: number) {
  return points[place - 1] ?? 0;
}
export function teamStandings(rows: (typeof playerEntry)[]) {
  type Result = {
    team: typeof playerEntry.team;
    points: number;
    drivers: { name: string; place: number; points: number }[];
  };
  const totals = new Map<typeof playerEntry.team, Result>();
  rows.forEach(({ team, name }, index) => {
    const place = index + 1,
      points = racePoints(place);
    let row = totals.get(team);
    if (!row) {
      row = { team, points: 0, drivers: [] };
      totals.set(team, row);
    }
    row.points += points;
    row.drivers.push({ name, place, points });
  });
  return [...totals.values()].sort(
    (a, b) => b.points - a.points || a.drivers[0].place - b.drivers[0].place,
  );
}
