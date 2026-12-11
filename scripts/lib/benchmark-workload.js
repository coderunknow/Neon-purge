'use strict';

// The game guards HP against tampering by capping it at 1.5× maxHp. Raise the
// cap before setting health so the live benchmark can survive its spawn ramp.
function prepareInvulnerablePlayer(qa, minimumHealth = 100000000) {
  if (!qa || typeof qa.getPlayer !== 'function') throw new Error('benchmark QA player API is unavailable');
  const player = qa.getPlayer();
  if (!player) throw new Error('player missing from active benchmark run');
  const currentMaxHp = Number.isFinite(player.maxHp) ? player.maxHp : 100;
  player.maxHp = Math.max(currentMaxHp, minimumHealth);
  const currentHp = Number.isFinite(player.hp) ? player.hp : player.maxHp;
  player.hp = Math.max(currentHp, player.maxHp);
  return player;
}

module.exports = { prepareInvulnerablePlayer };
