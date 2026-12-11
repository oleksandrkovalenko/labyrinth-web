// Music, footsteps, monster noises and discovery sounds.
const VOLUME = { music: 0.35, noise: 0.8, meet: 0.9, step: 0.45 };
const HEARING_RANGE = 18;
const NOISE_PAUSE = [3, 8];

const pause = () => NOISE_PAUSE[0] + Math.random() * (NOISE_PAUSE[1] - NOISE_PAUSE[0]);

export async function createSounds(monsters) {
  const context = new AudioContext();
  const master = context.createGain();
  master.connect(context.destination);

  const names = ['music', 'meet', 'all_found', 'step_1', 'step_2',
    ...monsters.map((monster) => monster.name)];
  const buffers = {};
  await Promise.all(names.map(async (name) => {
    try {
      const response = await fetch(`assets/sounds/${name}.wav`);
      buffers[name] = await context.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn(`Sound ${name} could not be loaded`, error);
    }
  }));

  function play(name, volume, loop = false) {
    if (!buffers[name]) return;
    const source = context.createBufferSource();
    source.buffer = buffers[name];
    source.loop = loop;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(master);
    source.start();
    sounds.played?.(name, volume);
  }

  const waits = new Map(monsters.map((m) => [m, 0.5 + Math.random() * NOISE_PAUSE[1]]));
  let musicStarted = false;
  let fanfareWait = null;

  const sounds = {
    muted: false,
    // Browsers only allow sound after the player has clicked
    resume() {
      context.resume();
      if (!musicStarted) {
        musicStarted = true;
        play('music', VOLUME.music, true);
      }
    },
    suspend() { context.suspend(); },
    toggle() {
      sounds.muted = !sounds.muted;
      master.gain.value = sounds.muted ? 0 : 1;
    },
    step(number) { play(`step_${(number % 2) + 1}`, VOLUME.step); },
    // A chime and the monster's own noise; a fanfare after the last one
    meet(monster, last) {
      waits.set(monster, pause());
      monster.hop();
      play('meet', VOLUME.meet);
      play(monster.name, VOLUME.noise);
      if (last) fanfareWait = 1.5;
    },
    // Now and then each monster nearby makes its noise
    update(dt, player) {
      if (fanfareWait !== null) {
        fanfareWait -= dt;
        if (fanfareWait <= 0) {
          fanfareWait = null;
          play('all_found', VOLUME.meet);
        }
      }
      for (const monster of monsters) {
        waits.set(monster, waits.get(monster) - dt);
        if (waits.get(monster) > 0) continue;
        waits.set(monster, pause());
        const distance = Math.hypot(player.x - monster.x, player.z - monster.z);
        const volume = VOLUME.noise * Math.max(0, 1 - distance / HEARING_RANGE) ** 2;
        if (volume > 0.01) {
          monster.hop();
          play(monster.name, volume);
        }
      }
    },
  };
  return sounds;
}
