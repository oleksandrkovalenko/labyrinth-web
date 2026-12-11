// Things that fill the maze: pillars, doors and rocks.
import * as THREE from 'three';
import { CELL_SIZE, PILLAR, PILLAR_RADIUS, centreOf } from './maze.js';
import { WALL_HEIGHT, loadTexture, surfaceMaterial } from './scenery.js';

const DOOR_HEIGHT = 2.4;
const DOOR_WANTED = 12;
const DOOR_SPACING = 5; // cells between doors, at least
const DOOR_RANGE = 4.5; // a door opens when someone is this close
const DOOR_SPEED = 3; // opens fully in a third of a second
const DOOR_ANGLE = 1.5; // radians
const ROCKS_PER_CELL = 0.25;

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Straight bits of corridor, with a wall on each side, for the doors.
// A door is {col, row, x, z, turn}; turn is 0 when the corridor runs along z.
export function planDoors(grid, wanted = DOOR_WANTED) {
  const isWall = (col, row) => grid[row][col] !== 0 && grid[row][col] !== PILLAR;
  const spots = [];
  grid.forEach((values, row) => values.forEach((value, col) => {
    if (value !== 0 || col + row < 6) return; // not near the start
    const [east, west, south, north] = NEIGHBOURS.map(([dc, dr]) => isWall(col + dc, row + dr));
    const opens = NEIGHBOURS.map(([dc, dr]) => grid[row + dr][col + dc] === 0);
    if (east && west && opens[2] && opens[3]) spots.push({ col, row, turn: 0 });
    else if (south && north && opens[0] && opens[1]) spots.push({ col, row, turn: Math.PI / 2 });
  }));

  const doors = [];
  while (spots.length && doors.length < wanted) {
    const spot = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
    if (doors.some((d) => Math.abs(d.col - spot.col) + Math.abs(d.row - spot.row) < DOOR_SPACING)) {
      continue;
    }
    [spot.x, spot.z] = centreOf([spot.col, spot.row]);
    doors.push(spot);
  }
  return doors;
}

// Planks held by two iron bands
function woodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const pen = canvas.getContext('2d');
  for (let plank = 0; plank < 4; plank++) {
    const red = 105 + Math.random() * 35;
    pen.fillStyle = `rgb(${red},${red * 0.62},${red * 0.32})`;
    pen.fillRect(plank * 32, 0, 32, 256);
    for (let grain = 0; grain < 14; grain++) {
      const x = plank * 32 + 3 + Math.random() * 26;
      pen.strokeStyle = `rgba(40,20,8,${0.1 + Math.random() * 0.2})`;
      pen.beginPath();
      pen.moveTo(x, 0);
      pen.bezierCurveTo(x + 5, 80, x - 5, 170, x + 2, 256);
      pen.stroke();
    }
    pen.fillStyle = 'rgba(20,10,4,0.75)';
    pen.fillRect(plank * 32, 0, 2, 256);
  }
  for (const y of [34, 200]) {
    pen.fillStyle = '#2b2b30';
    pen.fillRect(0, y, 128, 18);
    pen.fillStyle = '#74747e';
    for (let x = 8; x < 128; x += 16) {
      pen.beginPath();
      pen.arc(x, y + 9, 2.5, 0, 7);
      pen.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

// Two leaves hinged at the walls, with stone above them
function buildDoor(door, wood, stone) {
  const group = new THREE.Group();
  group.position.set(door.x, 0, door.z);
  group.rotation.y = door.turn;

  const leaf = new THREE.BoxGeometry(CELL_SIZE / 2 - 0.04, DOOR_HEIGHT, 0.12);
  const hinges = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * CELL_SIZE / 2, DOOR_HEIGHT / 2, 0);
    const mesh = new THREE.Mesh(leaf, wood);
    mesh.position.x = -side * (CELL_SIZE / 4 - 0.01);
    hinge.add(mesh);
    group.add(hinge);
    return hinge;
  });
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT - DOOR_HEIGHT, 0.5), stone);
  lintel.position.y = DOOR_HEIGHT + (WALL_HEIGHT - DOOR_HEIGHT) / 2;
  group.add(lintel);
  return { ...door, group, hinges, amount: 0, side: 1 };
}

// Pillars: a round shaft with a square base and top
function buildPillars(scene, grid, stone) {
  const cells = [];
  grid.forEach((values, row) => values.forEach((value, col) => {
    if (value === PILLAR) cells.push(centreOf([col, row]));
  }));
  if (!cells.length) return;

  const shaft = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(PILLAR_RADIUS * 0.82, PILLAR_RADIUS * 0.82, WALL_HEIGHT, 24),
    stone(new THREE.Vector2(2, 1)), cells.length);
  const ends = new THREE.InstancedMesh(
    new THREE.BoxGeometry(PILLAR_RADIUS * 2.2, 0.3, PILLAR_RADIUS * 2.2), stone(), cells.length * 2);
  const matrix = new THREE.Matrix4();
  cells.forEach(([x, z], i) => {
    shaft.setMatrixAt(i, matrix.setPosition(x, WALL_HEIGHT / 2, z));
    ends.setMatrixAt(2 * i, matrix.setPosition(x, 0.15, z));
    ends.setMatrixAt(2 * i + 1, matrix.setPosition(x, WALL_HEIGHT - 0.15, z));
  });
  shaft.frustumCulled = ends.frustumCulled = false;
  scene.add(shaft, ends);
}

// A lumpy stone: the bumps depend on the position, so the corners stay joined
function rockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    const lump = 1 + 0.25 * Math.sin(x * 4.1 + z * 2.3) * Math.cos(y * 3.7 + x * 1.9);
    points.setXYZ(i, x * lump, y * lump, z * lump);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Small groups of stones lying about. You walk over them.
function buildRocks(scene, grid, doors, material) {
  const taken = new Set(doors.map(({ col, row }) => `${col},${row}`));
  const open = [];
  grid.forEach((values, row) => values.forEach((value, col) => {
    if (value === 0 && col + row > 3 && !taken.has(`${col},${row}`)) open.push([col, row]);
  }));

  const placed = [];
  for (let i = 0; i < Math.round(open.length * ROCKS_PER_CELL); i++) {
    const [centreX, centreZ] = centreOf(pick(open));
    const size = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < size; k++) {
      const radius = 0.1 + Math.random() ** 2 * 0.35;
      placed.push(new THREE.Matrix4().compose(
        new THREE.Vector3(centreX + (Math.random() - 0.5) * 2.4, radius * 0.2,
          centreZ + (Math.random() - 0.5) * 2.4),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(
          (Math.random() - 0.5) * 0.5, Math.random() * 6.3, (Math.random() - 0.5) * 0.5)),
        new THREE.Vector3(radius, radius * 0.6, radius)));
    }
  }
  const rocks = new THREE.InstancedMesh(rockGeometry(), material, placed.length);
  placed.forEach((matrix, i) => rocks.setMatrixAt(i, matrix));
  rocks.frustumCulled = false;
  scene.add(rocks);
}

export async function createProps(scene, grid, doors) {
  const stoneMap = await loadTexture('stone_wall');
  const stone = (scale) => surfaceMaterial(stoneMap, scale);
  const wood = surfaceMaterial(woodTexture());

  buildPillars(scene, grid, stone);
  buildRocks(scene, grid, doors, stone());
  const built = doors.map((door) => {
    const made = buildDoor(door, wood, stone());
    scene.add(made.group);
    return made;
  });

  return {
    doors: built,
    // Doors open when the player or a monster comes close, away from them
    update(dt, player, monsters) {
      for (const door of built) {
        let nearest = null;
        let best = DOOR_RANGE;
        for (const who of [player, ...monsters]) {
          const distance = Math.hypot(who.x - door.x, who.z - door.z);
          if (distance < best) [nearest, best] = [who, distance];
        }
        if (nearest && door.amount === 0) {
          const across = (nearest.x - door.x) * Math.sin(door.turn)
            + (nearest.z - door.z) * Math.cos(door.turn);
          door.side = across >= 0 ? 1 : -1;
        }
        door.amount = THREE.MathUtils.clamp(door.amount + (nearest ? 1 : -1) * DOOR_SPEED * dt, 0, 1);
        const swing = (1 - (1 - door.amount) ** 2) * DOOR_ANGLE * door.side;
        door.hinges[0].rotation.y = swing;
        door.hinges[1].rotation.y = -swing;
      }
    },
  };
}
