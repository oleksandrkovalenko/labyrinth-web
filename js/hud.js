// What is drawn on top of the maze: the guide arrow, mini-map and messages.
import * as THREE from 'three';
import { aimPoint, cellOf, findRoute, visibleCells } from './maze.js';

const FOUND_DISTANCE = 2.0; // how close you must get to find a monster
const ARROW_TURN_RATE = 10;
const MAP_CELL = 10; // pixels
const MAP_COLOURS = {
  unknown: '#14141c', seen: '#6e695f', visited: '#d2c396', monster: '#e628c8', found: '#28dc50',
  1: '#5a5a64', 3: '#2850dc', 7: '#c83c32', 9: '#8c8c96', door: '#a06a2c',
};

function buildArrow() {
  // The corners in a 256 x 256 drawing, starting at the tip
  const outline = [[128, 8], [236, 128], [170, 128], [170, 248], [86, 248], [86, 128], [20, 128]]
    .map(([u, v]) => new THREE.Vector2(((u - 128) / 256) * 0.42, ((128 - v) / 256) * 0.42));
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline),
    { depth: 0.06, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2); // lie flat, with the tip pointing away
  const top = new THREE.MeshBasicMaterial({ color: 0xffd21e });
  const sides = new THREE.MeshBasicMaterial({ color: 0xaa780a });
  const arrow = new THREE.Mesh(geometry, [top, sides]);
  const edge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      outline.map((p) => new THREE.Vector3(p.x, 0.062, -p.y))),
    new THREE.LineBasicMaterial({ color: 0x281e00 }));
  arrow.add(edge);
  return arrow;
}

function element(parent, style, text = '') {
  const node = document.createElement('div');
  node.style.cssText = `position:fixed;color:#fff;font:15px system-ui,sans-serif;`
    + `text-shadow:0 1px 3px #000;pointer-events:none;${style}`;
  node.textContent = text;
  parent.appendChild(node);
  return node;
}

export function createHud(container, grid, monsters, doors = [], touch = false) {
  const doorKeys = new Set(doors.map(({ col, row }) => `${col},${row}`));
  // The arrow has its own scene, drawn over the maze
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10);
  const tilt = new THREE.Group();
  tilt.position.set(0, -0.5, -1.3);
  tilt.rotation.x = THREE.MathUtils.degToRad(8);
  const arrow = buildArrow();
  tilt.add(arrow);
  scene.add(tilt);

  // Touch screens have labelled buttons instead of keys
  if (!touch) {
    element(container, 'left:12px;top:10px;max-width:calc(100% - 38vh)',
      'WASD / arrows: move · Mouse: look · M: map · N: sound · B: shake · L: light · F: full screen · Esc: pause');
  }
  const counter = element(container, 'left:0;right:0;bottom:14px;text-align:center;font-size:18px');
  const notice = element(container, 'left:0;right:0;top:14%;text-align:center;font-size:26px');

  const map = document.createElement('canvas');
  map.width = grid[0].length * MAP_CELL;
  map.height = grid.length * MAP_CELL;
  map.style.cssText = `position:fixed;right:12px;top:${touch ? 60 : 12}px;`
    + 'width:34vmin;height:34vmin;pointer-events:none';
  container.appendChild(map);
  const pen = map.getContext('2d');

  const seen = new Set();
  const visited = new Set();
  const found = new Set();
  let heading = null; // direction the arrow points, as a camera yaw
  let noticeTime = 0;

  const showCount = () => {
    counter.textContent = found.size === monsters.length
      ? `You found all ${monsters.length} monsters!`
      : `Monsters found: ${found.size} / ${monsters.length}`;
  };
  showCount();

  function drawMap(player) {
    pen.fillStyle = MAP_COLOURS.unknown;
    pen.fillRect(0, 0, map.width, map.height);
    for (const key of seen) {
      const [col, row] = key.split(',').map(Number);
      const value = grid[row][col];
      pen.fillStyle = value ? MAP_COLOURS[value]
        : doorKeys.has(key) ? MAP_COLOURS.door
          : MAP_COLOURS[visited.has(key) ? 'visited' : 'seen'];
      pen.fillRect(col * MAP_CELL, row * MAP_CELL, MAP_CELL, MAP_CELL);
    }
    for (const monster of monsters) {
      const cell = cellOf(monster.x, monster.z);
      if (!found.has(monster) && !seen.has(String(cell))) continue;
      pen.fillStyle = MAP_COLOURS[found.has(monster) ? 'found' : 'monster'];
      pen.beginPath();
      pen.arc((cell[0] + 0.5) * MAP_CELL, (cell[1] + 0.5) * MAP_CELL, MAP_CELL / 2, 0, 7);
      pen.fill();
      pen.stroke();
    }
    // The player: a pointer facing the way you look
    const scale = MAP_CELL / 3;
    pen.save();
    pen.translate(player.x * scale, player.z * scale);
    pen.rotate(-player.yaw);
    pen.beginPath();
    pen.moveTo(0, -10);
    pen.lineTo(8, 9);
    pen.lineTo(0, 5);
    pen.lineTo(-8, 9);
    pen.closePath();
    pen.fillStyle = '#fff';
    pen.fill();
    pen.lineWidth = 2;
    pen.stroke();
    pen.restore();
  }

  return {
    scene,
    camera,
    found,
    arrow,
    get heading() { return heading; },
    toggleMap() { map.hidden = !map.hidden; },
    announce(text) {
      notice.textContent = text;
      noticeTime = 2;
    },
    // Returns the monsters found just now
    update(dt, player) {
      const fresh = monsters.filter((m) => !found.has(m)
        && Math.hypot(player.x - m.x, player.z - m.z) <= FOUND_DISTANCE);
      for (const monster of fresh) found.add(monster);
      if (fresh.length) showCount();

      if (noticeTime > 0) {
        noticeTime -= dt;
        if (noticeTime <= 0) notice.textContent = '';
      }

      const here = cellOf(player.x, player.z);
      visited.add(String(here));
      for (const cell of visibleCells(grid, here)) seen.add(String(cell));
      drawMap(player);

      // The arrow leads to the closest monster not yet found
      const left = monsters.filter((m) => !found.has(m));
      const route = findRoute(grid, here, left.map((m) => cellOf(m.x, m.z)));
      arrow.visible = Boolean(route);
      if (!route) return fresh;
      const goal = String(route[route.length - 1]);
      const target = left.find((m) => String(cellOf(m.x, m.z)) === goal);
      const [x, z] = aimPoint(grid, player.x, player.z, route, [target.x, target.z]);
      const wanted = Math.atan2(player.x - x, player.z - z);
      if (heading === null) heading = wanted;
      const turn = wanted - heading;
      heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, ARROW_TURN_RATE * dt);
      arrow.rotation.y = heading - player.yaw;
      return fresh;
    },
  };
}
