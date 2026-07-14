import { LEVELS, PARTS } from '../src/levels.js';

const DEG = Math.PI / 180;
const DT = 1 / 120;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function closestPoint(ball, segment) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = clamp(((ball.x - segment.x1) * dx + (ball.y - segment.y1) * dy) / lengthSquared, 0, 1);
  const x = segment.x1 + dx * t;
  const y = segment.y1 + dy * t;
  return { distance: Math.hypot(ball.x - x, ball.y - y), x, y };
}

function partSegment(part) {
  const definition = PARTS[part.type];
  const half = definition.length / 2;
  const angle = part.angle * DEG;
  const dx = Math.cos(angle) * half;
  const dy = Math.sin(angle) * half;
  return {
    x1: part.x - dx,
    y1: part.y - dy,
    x2: part.x + dx,
    y2: part.y + dy,
    thickness: definition.thickness,
    kind: part.type,
    source: part
  };
}

function collideSegment(ball, surface, events, time) {
  const closest = closestPoint(ball, surface);
  const desired = ball.radius + (surface.thickness || 8) / 2;
  if (closest.distance >= desired) return;
  const sx = surface.x2 - surface.x1;
  const sy = surface.y2 - surface.y1;
  const length = Math.hypot(sx, sy) || 1;
  let nx;
  let ny;
  if (closest.distance > 0.001) {
    nx = (ball.x - closest.x) / closest.distance;
    ny = (ball.y - closest.y) / closest.distance;
  } else {
    nx = -sy / length;
    ny = sx / length;
    if (ny > 0) { nx *= -1; ny *= -1; }
  }
  const correction = desired - closest.distance + 0.12;
  ball.x += nx * correction;
  ball.y += ny * correction;
  const normalVelocity = ball.vx * nx + ball.vy * ny;
  if (normalVelocity < 0) {
    let restitution = 0.15;
    if (surface.kind === 'spring') restitution = 0.34;
    else if (surface.kind === 'gate') restitution = 0.25;
    ball.vx -= (1 + restitution) * normalVelocity * nx;
    ball.vy -= (1 + restitution) * normalVelocity * ny;
    const tangentX = -ny;
    const tangentY = nx;
    const tangentVelocity = ball.vx * tangentX + ball.vy * tangentY;
    const friction = surface.kind === 'terrain' || surface.kind === 'plank' ? 0.006 : 0.002;
    ball.vx -= tangentVelocity * tangentX * friction;
    ball.vy -= tangentVelocity * tangentY * friction;
  }
  if (surface.kind === 'conveyor') {
    const tangentX = sx / length;
    const tangentY = sy / length;
    ball.vx += tangentX * (surface.speed || 100) * DT * 3;
    ball.vy += tangentY * (surface.speed || 100) * DT * 3;
  }
  if (surface.kind === 'spring' && surface.source) {
    const key = surface.source.id;
    if (!ball.cooldowns[key]) {
      const angle = surface.source.angle * DEG;
      const direction = { x: Math.sin(angle), y: -Math.cos(angle) };
      ball.vx = ball.vx * 0.12 + direction.x * 930;
      ball.vy = ball.vy * 0.12 + direction.y * 930;
      ball.x += direction.x * 8;
      ball.y += direction.y * 8;
      ball.cooldowns[key] = 0.36;
      events.push({ type: 'spring', time, x: ball.x, y: ball.y });
    }
  }
}

function collideRoundBody(ball, part, radius, restitution) {
  const dx = ball.x - part.x;
  const dy = ball.y - part.y;
  const dist = Math.hypot(dx, dy);
  const desired = radius + ball.radius;
  if (dist >= desired) return;
  const nx = dist > 0.001 ? dx / dist : 0;
  const ny = dist > 0.001 ? dy / dist : -1;
  ball.x = part.x + nx * desired;
  ball.y = part.y + ny * desired;
  const velocity = ball.vx * nx + ball.vy * ny;
  if (velocity < 0) {
    ball.vx -= (1 + restitution) * velocity * nx;
    ball.vy -= (1 + restitution) * velocity * ny;
  }
}

function collideBumper(ball, part, events, time) {
  const radius = PARTS.bumper.radius;
  if (Math.hypot(ball.x - part.x, ball.y - part.y) >= radius + ball.radius) return;
  const key = part.id;
  if (ball.cooldowns[key]) return;
  const angle = part.angle * DEG;
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  ball.x = part.x + direction.x * (radius + ball.radius + 5);
  ball.y = part.y + direction.y * (radius + ball.radius + 5);
  ball.vx = direction.x * 825;
  ball.vy = direction.y * 825;
  ball.cooldowns[key] = 0.34;
  events.push({ type: 'bumper', time, x: ball.x, y: ball.y, angle: part.angle });
}

function hitsHazard(ball, area) {
  const x = clamp(ball.x, area.x, area.x + area.w);
  const y = clamp(ball.y, area.y, area.y + area.h);
  return Math.hypot(ball.x - x, ball.y - y) < ball.radius * 0.72;
}

function simulate(level, maxTime = 20) {
  const placements = level.hint.map((part, index) => ({ ...part, id: `hint-${index}` }));
  const ball = {
    x: level.spawn.x,
    y: level.spawn.y,
    vx: level.spawn.vx || 0,
    vy: level.spawn.vy || 0,
    radius: 14,
    metal: Boolean(level.spawn.metal),
    cooldowns: {}
  };
  const switches = new Map(level.switches.map((item) => [item.channel, false]));
  const gates = new Map(level.gates.map((item) => [item.id, 0]));
  const events = [];
  const proximity = placements.map((part) => ({ type: part.type, min: Infinity, at: 0, x: 0, y: 0 }));
  let time = 0;

  for (let step = 0; step < maxTime / DT; step += 1) {
    time += DT;
    for (const key of Object.keys(ball.cooldowns)) ball.cooldowns[key] = Math.max(0, ball.cooldowns[key] - DT);
    let ax = 0;
    let ay = 690;
    const parts = [...level.fixed.map((part, index) => ({ ...part, id: part.id || `fixed-${index}` })), ...placements];
    for (const part of parts) {
      if (part.type === 'fan') {
        const angle = part.angle * DEG;
        const dx = ball.x - part.x;
        const dy = ball.y - part.y;
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        const forward = dx * dirX + dy * dirY;
        const lateral = Math.abs(dx * -dirY + dy * dirX);
        if (forward > -25 && forward < 245 && lateral < 46 + Math.max(0, forward) * 0.27) {
          const strength = 1040 * (1 - Math.max(0, forward) / 245 * 0.48);
          ax += dirX * strength;
          ay += dirY * strength;
        }
      } else if (part.type === 'magnet' && ball.metal) {
        const dx = part.x - ball.x;
        const dy = part.y - ball.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 52 && dist < 235) {
          const strength = 1320 * Math.pow(1 - dist / 235, 0.72);
          ax += dx / dist * strength;
          ay += dy / dist * strength;
        } else if (dist <= 52) {
          const key = `magnet-${part.id}`;
          if (!ball.cooldowns[key]) {
            const direction = part.angle * DEG;
            ball.vx += Math.cos(direction) * 520;
            ball.vy += Math.sin(direction) * 520;
            ball.cooldowns[key] = 0.7;
            events.push({ type: 'magnet', time, x: ball.x, y: ball.y });
          }
        }
      }
    }
    ball.vx += ax * DT;
    ball.vy += ay * DT;
    const drag = Math.pow(0.9991, DT * 120);
    ball.vx *= drag;
    ball.vy *= drag;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 1080) {
      ball.vx = ball.vx / speed * 1080;
      ball.vy = ball.vy / speed * 1080;
    }
    ball.x += ball.vx * DT;
    ball.y += ball.vy * DT;
    placements.forEach((part, index) => {
      const measure = PARTS[part.type].length
        ? closestPoint(ball, partSegment(part)).distance
        : Math.hypot(ball.x - part.x, ball.y - part.y);
      if (measure < proximity[index].min) proximity[index] = { type: part.type, min: measure, at: time, x: ball.x, y: ball.y };
    });

    const surfaces = [
      ...level.terrain.map((item) => ({ ...item, thickness: item.thickness || 10, kind: item.kind || 'terrain' })),
      ...placements.filter((part) => part.type === 'plank' || part.type === 'spring').map(partSegment),
      ...level.switches.map((plate) => ({
        x1: plate.x - plate.width / 2, y1: plate.y,
        x2: plate.x + plate.width / 2, y2: plate.y,
        thickness: 11, kind: 'switch', source: plate
      }))
    ];
    for (const gate of level.gates) {
      const progress = gates.get(gate.id) || 0;
      const offset = progress * (gate.height + 28);
      if (progress < 0.96) surfaces.push({
        x1: gate.x + gate.width / 2, y1: gate.y - offset,
        x2: gate.x + gate.width / 2, y2: gate.y + gate.height - offset,
        thickness: gate.width, kind: 'gate', source: gate
      });
    }
    for (let iteration = 0; iteration < 2; iteration += 1) {
      for (const surface of surfaces) collideSegment(ball, surface, events, time);
      for (const part of parts) {
        if (part.type === 'bumper') collideBumper(ball, part, events, time);
      }
    }
    for (const plate of level.switches) {
      if (!switches.get(plate.channel) && Math.abs(ball.x - plate.x) < plate.width / 2 + ball.radius && Math.abs(ball.y - plate.y) < ball.radius + 18) {
        switches.set(plate.channel, true);
        events.push({ type: 'relay', time, channel: plate.channel });
      }
    }
    for (const gate of level.gates) {
      const current = gates.get(gate.id) || 0;
      const target = switches.get(gate.channel) ? 1 : 0;
      gates.set(gate.id, clamp(current + Math.sign(target - current) * DT * 2.35, 0, 1));
    }
    if (level.hazards.some((area) => hitsHazard(ball, area)) || ball.y > 655 || ball.x < -70 || ball.x > 1030 || ball.y < -130) {
      return { status: 'failed', time, ball, events, proximity, switches: Object.fromEntries(switches) };
    }
    if (Math.hypot(ball.x - level.goal.x, ball.y - level.goal.y) < level.goal.radius - 1) {
      return { status: 'complete', time, ball, events, proximity, switches: Object.fromEntries(switches) };
    }
  }
  return { status: 'timeout', time, ball, events, proximity, switches: Object.fromEntries(switches) };
}

let failures = 0;
for (const level of LEVELS.filter((item) => item.kind === 'campaign')) {
  const result = simulate(level);
  const pass = result.status === 'complete';
  if (!pass) failures += 1;
  const ball = `${result.ball.x.toFixed(1)},${result.ball.y.toFixed(1)} v=${result.ball.vx.toFixed(1)},${result.ball.vy.toFixed(1)}`;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${level.number}. ${level.name}: ${result.status} ${result.time.toFixed(2)}s  ${ball}`);
  if (result.events.length) console.log(`      ${result.events.map((event) => `${event.type}@${event.time.toFixed(2)}${Number.isFinite(event.x) ? `(${event.x.toFixed(0)},${event.y.toFixed(0)})` : ''}`).join(' → ')}`);
  if (!pass) console.log(`      proximity=${result.proximity.map((item) => `${item.type}:${item.min.toFixed(1)}@${item.at.toFixed(2)}(${item.x.toFixed(0)},${item.y.toFixed(0)})`).join(', ')}`);
  if (level.switches.length) console.log(`      switches=${JSON.stringify(result.switches)}`);
}

if (failures) process.exitCode = 1;
