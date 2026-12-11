// The maze and the rules for moving in it. Nothing here draws anything.
// grid[row][col] is 0 for open floor, any other number is a wall.
// In the world, x goes along the columns and z along the rows.

export const CELL_SIZE = 3;
export const PLAYER_RADIUS = 0.4;
export const MONSTER_RADIUS = 0.45; // small enough for the player to squeeze past

// A pillar takes one grid cell but is round, so you can walk close around it
export const PILLAR = 9;
export const PILLAR_RADIUS = 0.9;

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function generateMaze(width = 21, height = 21, extraOpenings = 25) {
  const grid = Array.from({ length: height }, () => new Array(width).fill(1));

  // Carve passages with a depth-first search
  grid[1][1] = 0;
  const stack = [[1, 1]];
  while (stack.length) {
    const [col, row] = stack[stack.length - 1];
    const next = NEIGHBOURS
      .map(([dc, dr]) => [col + 2 * dc, row + 2 * dr])
      .filter(([c, r]) => c > 0 && c < width - 1 && r > 0 && r < height - 1 && grid[r][c]);
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [c, r] = pick(next);
    grid[(row + r) / 2][(col + c) / 2] = 0;
    grid[r][c] = 0;
    stack.push([c, r]);
  }

  // Knock through a few more walls so there is more than one route
  const inner = [];
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      if (grid[row][col] && (row + col) % 2 === 1) inner.push([col, row]);
    }
  }
  for (let i = 0; i < extraOpenings && inner.length; i++) {
    const [col, row] = inner.splice(Math.floor(Math.random() * inner.length), 1)[0];
    grid[row][col] = 0;
  }

  const halls = carveHalls(grid);

  // Give the walls different colours
  for (const cells of grid) {
    for (let col = 0; col < width; col++) {
      if (!cells[col]) continue;
      const chance = Math.random() * 9;
      cells[col] = chance < 6 ? 1 : chance < 8 ? 3 : 7;
    }
  }

  // Big halls get rows of pillars, with a free walkway all the way round
  for (const { col, row, w, h } of halls) {
    if (w < 5 && h < 5) continue;
    for (let j = 1; j < h - 1; j += 2) {
      for (let i = 1; i < w - 1; i += 2) grid[row + j][col + i] = PILLAR;
    }
  }
  return grid;
}

const HALL_SIZES = [3, 5, 5, 7]; // in cells

// Open up a few rectangles of the maze, away from the start and from each other
function carveHalls(grid, wanted = 4) {
  const width = grid[0].length;
  const height = grid.length;
  const halls = [];
  for (let attempt = 0; attempt < 100 && halls.length < wanted; attempt++) {
    const w = pick(HALL_SIZES);
    const h = pick(HALL_SIZES);
    const col = 1 + 2 * Math.floor(Math.random() * (Math.floor((width - w - 2) / 2) + 1));
    const row = 1 + 2 * Math.floor(Math.random() * (Math.floor((height - h - 2) / 2) + 1));
    if (col + w > width - 1 || row + h > height - 1) continue;
    if (col <= 4 && row <= 4) continue; // keep the start as it is
    // Leave at least two cells of wall between halls
    if (halls.some((o) => col < o.col + o.w + 2 && o.col < col + w + 2
      && row < o.row + o.h + 2 && o.row < row + h + 2)) continue;
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) grid[r][c] = 0;
    }
    halls.push({ col, row, w, h });
  }
  return halls;
}

export const cellOf = (x, z) => [Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE)];

export const centreOf = ([col, row]) => [(col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE];

export function isWall(grid, x, z) {
  const [col, row] = cellOf(x, z);
  const value = grid[row]?.[col];
  if (value === PILLAR) {
    const [centreX, centreZ] = centreOf([col, row]);
    return Math.hypot(x - centreX, z - centreZ) < PILLAR_RADIUS;
  }
  return value !== 0;
}

// Check the four corners of the player's square footprint
export function collides(grid, x, z) {
  const r = PLAYER_RADIUS;
  return isWall(grid, x - r, z - r) || isWall(grid, x + r, z - r)
    || isWall(grid, x - r, z + r) || isWall(grid, x + r, z + r);
}

// Steer a movement around a monster, so that it never traps the player
function goAround(grid, player, monster, moveX, moveZ) {
  const reach = MONSTER_RADIUS + PLAYER_RADIUS;
  const distance = Math.hypot(player.x + moveX - monster.x, player.z + moveZ - monster.z);
  const now = Math.hypot(player.x - monster.x, player.z - monster.z);
  // Walking away is always allowed
  if (distance >= reach || distance >= now || !distance) return [moveX, moveZ];

  const step = Math.hypot(moveX, moveZ);
  const outX = (player.x - monster.x) / now;
  const outZ = (player.z - monster.z) / now;
  const turn = outX * moveZ - outZ * moveX >= 0 ? 1 : -1;
  for (const side of [turn, -turn]) {
    const sideX = -outZ * side * step;
    const sideZ = outX * side * step;
    if (!collides(grid, player.x + sideX, player.z + sideZ)) return [sideX, sideZ];
  }
  return [0, 0];
}

// Walk, sliding along walls and around monsters
export function movePlayer(grid, player, monsters, moveX, moveZ) {
  for (const monster of monsters) {
    [moveX, moveZ] = goAround(grid, player, monster, moveX, moveZ);
  }
  if (!collides(grid, player.x + moveX, player.z)) player.x += moveX;
  if (!collides(grid, player.x, player.z + moveZ)) player.z += moveZ;
}

// Check that no wall stands between two points
export function inSight(grid, x, z, toX, toZ) {
  const samples = Math.floor(Math.hypot(toX - x, toZ - z) / 0.25) + 1;
  for (let i = 1; i < samples; i++) {
    if (isWall(grid, x + ((toX - x) * i) / samples, z + ((toZ - z) * i) / samples)) return false;
  }
  return true;
}

const key = ([col, row]) => `${col},${row}`;

// The shortest walk from the start cell to the closest target cell, as a list
// of cells, or null. targets is a list of cells.
export function findRoute(grid, start, targets) {
  const wanted = new Set(targets.map(key));
  const cameFrom = new Map([[key(start), null]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    let cell = queue[head];
    if (wanted.has(key(cell))) {
      const route = [];
      for (; cell; cell = cameFrom.get(key(cell))) route.unshift(cell);
      return route;
    }
    for (const [dc, dr] of NEIGHBOURS) {
      const next = [cell[0] + dc, cell[1] + dr];
      if (!grid[next[1]][next[0]] && !cameFrom.has(key(next))) {
        cameFrom.set(key(next), cell);
        queue.push(next);
      }
    }
  }
  return null;
}

// Check that the player can walk in a straight line between two points
function clearLine(grid, x, z, toX, toZ) {
  const samples = Math.floor(Math.hypot(toX - x, toZ - z) / 0.2) + 1;
  for (let i = 1; i <= samples; i++) {
    if (collides(grid, x + ((toX - x) * i) / samples, z + ((toZ - z) * i) / samples)) return false;
  }
  return true;
}

// The furthest point along the route that can be walked to in a straight line.
// end is the exact spot to reach in the last cell.
export function aimPoint(grid, x, z, route, end, lookAhead = 4) {
  const points = route.map(centreOf);
  points[points.length - 1] = end;
  for (let i = Math.min(points.length - 1, lookAhead); i > 0; i--) {
    if (clearLine(grid, x, z, ...points[i])) return points[i];
  }
  // Too close to a corner: head back to the middle of the current cell first
  return points[0];
}

// Open cells for monsters, away from the start and not next to each other
export function monsterCells(grid, count) {
  const free = new Set();
  grid.forEach((values, row) => values.forEach((value, col) => {
    if (!value) free.add(key([col, row]));
  }));
  const candidates = [...free].map((text) => text.split(',').map(Number))
    .filter(([col, row]) => col + row > 4);
  const chosen = [];
  while (candidates.length && chosen.length < count) {
    const cell = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
    if (!chosen.some(([c, r]) => Math.abs(cell[0] - c) + Math.abs(cell[1] - r) <= 1)) {
      chosen.push(cell);
    }
  }
  return chosen;
}

// What can be made out from a cell: its surroundings and straight corridors
export function visibleCells(grid, start, sight = 4) {
  const seen = [];
  for (const [dc, dr] of NEIGHBOURS) {
    let [col, row] = start;
    for (let i = 0; i <= sight && !grid[row][col]; i++, col += dc, row += dr) {
      for (let r = row - 1; r <= row + 1; r++) {
        for (let c = col - 1; c <= col + 1; c++) {
          if (grid[r]?.[c] !== undefined) seen.push([c, r]);
        }
      }
    }
  }
  return seen;
}

const REST_CHANCE = 0.15;
const PERSONAL_SPACE = 1.4; // a monster does not walk closer to the player

const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

// Walks a monster from cell to cell, turning back only when it has to
export class Wanderer {
  constructor(cell, speed) {
    this.cell = cell;
    this.previous = null;
    this.target = null;
    this.speed = speed;
    this.rest = Math.random() * 2.5;
    [this.x, this.z] = centreOf(cell);
  }

  // Would walking to this point run into the player?
  approaching([toX, toZ], player) {
    const awayX = player.x - this.x;
    const awayZ = player.z - this.z;
    return Math.hypot(awayX, awayZ) < PERSONAL_SPACE
      && (toX - this.x) * awayX + (toZ - this.z) * awayZ > 0;
  }

  choose(grid, others, player) {
    const [col, row] = this.cell;
    const taken = (cell) => others.some((other) => other !== this
      && (same(other.cell, cell) || same(other.target, cell)));
    const ways = NEIGHBOURS
      .map(([dc, dr]) => [col + dc, row + dr])
      .filter((cell) => !grid[cell[1]][cell[0]] && !taken(cell)
        && !this.approaching(centreOf(cell), player));
    const ahead = ways.filter((cell) => !same(cell, this.previous));
    return ahead.length ? pick(ahead) : ways[0] ?? null;
  }

  // Returns the direction walked as [x, z], or null when standing still
  update(grid, dt, others, player) {
    if (!this.target) {
      this.rest -= dt;
      if (this.rest > 0) return null;
      this.target = this.choose(grid, others, player);
      if (!this.target) {
        this.rest = 0.3;
        return null;
      }
    }

    let [goalX, goalZ] = centreOf(this.target);
    if (this.approaching([goalX, goalZ], player)) {
      // The player is in the way: turn round
      [this.cell, this.target] = [this.target, this.cell];
      this.previous = null;
      [goalX, goalZ] = centreOf(this.target);
      if (this.approaching([goalX, goalZ], player)) return null;
    }

    const dx = goalX - this.x;
    const dz = goalZ - this.z;
    const distance = Math.hypot(dx, dz);
    const step = this.speed * dt;
    if (distance <= step) {
      [this.x, this.z] = [goalX, goalZ];
      [this.previous, this.cell, this.target] = [this.cell, this.target, null];
      this.rest = Math.random() < REST_CHANCE ? 0.8 + Math.random() * 1.7 : 0;
    } else {
      this.x += (dx / distance) * step;
      this.z += (dz / distance) * step;
    }
    return distance ? [dx, dz] : null;
  }
}
